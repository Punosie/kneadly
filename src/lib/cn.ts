import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Joins class names; later Tailwind utilities override earlier conflicting ones (e.g. w-full vs w-[200px]). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
