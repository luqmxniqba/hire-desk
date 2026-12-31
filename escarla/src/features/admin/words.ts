import { regionalFormat } from "@/i18n/format";
import { formatMoney } from "@/lib/money";

/** Dates, counts and amounts, written one way across the administration area. */

const format = regionalFormat("en");
export const day = (at: Date | string) => format.dateTime(new Date(at), "day");
export const moment = (at: Date | string) => format.dateTime(new Date(at), "moment");
export const count = (value: number) => format.number(value);
export const money = (minor: number, currency = "GBP") => formatMoney(minor, currency, "en");
export const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value === 1 ? one : many}`;
