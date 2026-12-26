import type { Language } from "@/lib/storage";
import {
  pageFramePanel as panelEn,
  pageFrameToast as toastEn,
} from "../../../public/_locales/en/messages.json";
import {
  pageFramePanel as panelFr,
  pageFrameToast as toastFr,
} from "../../../public/_locales/fr/messages.json";

/** Only these texts, not lib/i18n: this script is loaded by every page of the followed sites. */
export const FRAME_TITLES: Record<Language, { panel: string; toast: string }> = {
  fr: { panel: panelFr.message, toast: toastFr.message },
  en: { panel: panelEn.message, toast: toastEn.message },
};
