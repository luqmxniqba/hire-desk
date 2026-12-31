/** What a report is about. A photograph or a message names itself; everything else is the person. */
export type ReportSource =
  | { kind: "profile" }
  | { kind: "photo"; photo: string }
  /** Without a message id the report is about the conversation as a whole. */
  | { kind: "message"; message?: string };

/** One line of the sealed copy kept with a report, as staff see it when they open the evidence. */
export type EvidenceLine = { at: string; from: "them" | "reporter"; reported?: boolean; text: string };
