/** A period in whole years if it comes out at that, give or take a leap day, and in days if it doesn't. */
export function spanOf(days: number): { unit: "years" | "days"; count: number } {
  const years = Math.round(days / 365.25);
  return years > 0 && Math.abs(days - years * 365.25) < 3 ? { unit: "years", count: years } : { unit: "days", count: days };
}
