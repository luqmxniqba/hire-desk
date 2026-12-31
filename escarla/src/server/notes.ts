import "server-only";

/** Ties an encrypted private note to who wrote it and who it is about, so it can't be read under another name. */
export const noteSubject = (author: string, about: string) => `${author}:${about}`;
