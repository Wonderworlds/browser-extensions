import type { PageAnalysis, Site, Source, Work } from "./model";

/** Builders for tests: valid objects with only the fields that matter overridden. */

export const makeSource = (over: Partial<Source> = {}): Source => ({
  siteId: "site",
  key: "/w",
  url: "https://a.test/w",
  title: "Work",
  total: null,
  complete: false,
  chapters: [],
  offset: 0,
  lastReadAt: null,
  ...over,
});

export const makeWork = (over: Partial<Work> = {}): Work => ({
  id: "work",
  title: "Work",
  altTitles: [],
  authors: null,
  rating: null,
  favorite: false,
  ratingAsked: false,
  typeId: null,
  familyId: null,
  cover: null,
  state: "reading",
  total: null,
  readThrough: 0,
  reread: null,
  extra: [],
  position: null,
  history: [],
  saga: null,
  tags: [],
  note: "",
  externalIds: {},
  sources: [makeSource()],
  createdAt: 1,
  updatedAt: 1,
  lastReadAt: null,
  ...over,
});

export const makeSite = (over: Partial<Site> = {}): Site => ({
  id: "site",
  name: "a.test",
  origins: ["https://a.test"],
  enabled: true,
  measure: "pages",
  selectors: {},
  typeId: null,
  addedAt: 1,
  ...over,
});

export const makeAnalysis = (over: Partial<PageAnalysis> = {}): PageAnalysis => ({
  url: "https://a.test/w/8",
  origin: "https://a.test",
  kind: "chapter",
  key: "/w",
  workUrl: "https://a.test/w",
  title: "Work",
  altTitles: [],
  cover: null,
  chapter: 8,
  total: null,
  complete: null,
  externalIds: {},
  tags: [],
  authors: [],
  chapters: [],
  pages: 10,
  hasZone: true,
  missing: false,
  ...over,
});
