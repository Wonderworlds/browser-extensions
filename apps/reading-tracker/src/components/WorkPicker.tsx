import type { Library, Work } from "@/lib/model";

export interface WorkPickerProps {
  library: Library;
  /** Works highlighted under "Suggestions" while nothing is typed, best first. */
  suggestions: readonly Work[];
  onPick: (work: Work) => void;
  /** Work already chosen: shown in the field. */
  value?: Work | null;
  id?: string;
}

/** Searchable field that filters the library (titles, alternative titles, sagas). */
export function WorkPicker(_props: WorkPickerProps) {
  return null;
}
