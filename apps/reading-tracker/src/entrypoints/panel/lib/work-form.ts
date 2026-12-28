import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import {
  authorsSchema,
  chapterNumber,
  type Library,
  type PageAnalysis,
  type Saga,
  type Source,
  type Work,
  webUrl,
  workStateSchema,
} from "@/lib/model";
import { fold } from "@/lib/text";
import { z } from "@/lib/zod";

/** Values of the form that adds or edits a work: texts, as they are typed. */

export const NO_SAGA = "none";
export const NEW_SAGA = "new";
export const NO_TYPE = "none";

/** "10,5" and "10.5" are both accepted; null when it is not a chapter number. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  const result = /^\d+(\.\d+)?$/.test(trimmed) ? chapterNumber.safeParse(Number(trimmed)) : null;
  return result?.success ? result.data : null;
}

const numberField = z.string().refine((text) => text.trim() === "" || parseNumber(text) !== null, {
  error: () => t("formNumberInvalid"),
});

export const workFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { error: () => t("formTitleMissing") })
      .max(500),
    /** null: not known and not touched. An empty list is a choice of the user. */
    authors: authorsSchema.nullable(),
    cover: z
      .string()
      .trim()
      .refine((url) => url === "" || webUrl.safeParse(url).success, {
        error: () => t("formCoverInvalid"),
      }),
    chapter: numberField,
    total: numberField,
    state: workStateSchema,
    /** Only when the work is added. */
    type: z.string(),
    saga: z.string(),
    sagaTitle: z.string().trim().max(500),
    volume: numberField,
  })
  .refine((form) => form.saga !== NEW_SAGA || form.sagaTitle !== "", {
    path: ["sagaTitle"],
    error: () => t("formSagaMissing"),
  })
  .refine(({ chapter, total }) => (parseNumber(total) ?? Infinity) >= (parseNumber(chapter) ?? 0), {
    path: ["total"],
    error: () => t("formTotalTooSmall"),
  });
export type WorkFormValues = z.infer<typeof workFormSchema>;

const numberText = (n: number | null): string => (n === null ? "" : String(n));

export const EMPTY_FORM: WorkFormValues = {
  title: "",
  authors: null,
  cover: "",
  chapter: "",
  total: "",
  state: "todo",
  type: NO_TYPE,
  saga: NO_SAGA,
  sagaTitle: "",
  volume: "",
};

/** What the page says. The chapter it displays is being read: the previous one is the last read. */
export function formOfPage(
  page: PageAnalysis | null,
  typeId: string | null = null,
): WorkFormValues {
  if (!page || page.kind === "other") {
    return EMPTY_FORM;
  }
  const read = page.chapter === null ? 0 : Math.max(0, Math.ceil(page.chapter) - 1);
  return {
    ...EMPTY_FORM,
    title: page.title ?? "",
    authors: page.authors.length > 0 ? page.authors : null,
    cover: page.cover ?? "",
    chapter: read > 0 ? String(read) : "",
    total: numberText(page.total),
    state: page.chapter === null ? "todo" : "reading",
    type: typeId ?? NO_TYPE,
  };
}

export function formOfWork(work: Work): WorkFormValues {
  return {
    ...EMPTY_FORM,
    title: work.title,
    authors: work.authors,
    cover: work.cover ?? "",
    total: numberText(work.total),
    state: work.state,
    saga: work.saga?.id ?? NO_SAGA,
    volume: numberText(work.saga?.volume ?? null),
  };
}

/** The saga chosen, and the command that creates it when it is new. */
function sagaOf(
  form: WorkFormValues,
  sagas: readonly Saga[],
  newId: () => string,
): { saga: Work["saga"]; create: Command | null } {
  if (form.saga === NO_SAGA) {
    return { saga: null, create: null };
  }
  const volume = parseNumber(form.volume);
  if (form.saga !== NEW_SAGA) {
    return { saga: { id: form.saga, volume }, create: null };
  }
  const same = sagas.find((saga) => fold(saga.title) === fold(form.sagaTitle));
  if (same) {
    return { saga: { id: same.id, volume }, create: null };
  }
  const id = newId();
  return { saga: { id, volume }, create: { type: "addSaga", id, title: form.sagaTitle } };
}

/** The page as a source, when the site is followed and the page is about one work. */
export function sourceOfPage(library: Library, page: PageAnalysis | null, siteId: string | null) {
  const site = library.sites.find((item) => item.id === siteId);
  if (!page?.key || !site || page.kind === "other") {
    return null;
  }
  return {
    siteId: site.id,
    key: page.key,
    url: page.workUrl ?? page.url,
    title: page.title ?? "",
    total: page.total,
    complete: page.complete ?? false,
    chapters: page.chapters.toSorted((a, b) => a.n - b.n),
    offset: 0,
  } satisfies Omit<Source, "lastReadAt">;
}

export interface NewWork {
  id: string;
  commands: Command[];
}

/** Commands that add the work, the saga first. `page`: only when it is the page of this work. */
export function commandsToAdd(
  form: WorkFormValues,
  library: Library,
  page: PageAnalysis | null,
  siteId: string | null,
  tags: string[] = [],
  newId: () => string = () => crypto.randomUUID(),
): NewWork {
  const { saga, create } = sagaOf(form, library.sagas, newId);
  const source = sourceOfPage(library, page, siteId);
  const names = source && page ? [page.title ?? "", ...page.altTitles] : [];
  const altTitles = new Map(
    names
      .map((name) => name.trim())
      .filter((name) => name !== "" && fold(name) !== fold(form.title))
      .map((name) => [fold(name), name]),
  );
  const id = newId();
  const add: Command = {
    type: "addWorks",
    works: [
      {
        id,
        title: form.title,
        altTitles: [...altTitles.values()].slice(0, 100),
        authors: form.authors,
        cover: form.cover || null,
        state: form.state,
        typeId: form.type === NO_TYPE ? null : form.type,
        total: parseNumber(form.total),
        readThrough: parseNumber(form.chapter) ?? 0,
        saga,
        tags,
        externalIds: source && page ? page.externalIds : {},
        sources: source ? [{ ...source, lastReadAt: null }] : [],
      },
    ],
  };
  return { id, commands: create ? [create, add] : [add] };
}

export function commandsToEdit(
  form: WorkFormValues,
  work: Work,
  library: Library,
  newId: () => string = () => crypto.randomUUID(),
): Command[] {
  const { saga, create } = sagaOf(form, library.sagas, newId);
  const edit: Command = {
    type: "editWork",
    id: work.id,
    patch: {
      title: form.title,
      // Untouched: the site may have named them since the form was opened.
      ...(form.authors ? { authors: form.authors } : {}),
      cover: form.cover || null,
      total: parseNumber(form.total),
      saga,
    },
  };
  return create ? [create, edit] : [edit];
}
