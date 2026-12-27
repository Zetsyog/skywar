import { PAGE_SIZE, type PageMeta } from "@skywar/common";

/** A page of a list, and where it is among the others */
export interface Page<T> {
    rows: T[];
    meta: PageMeta;
}

/** @returns the OFFSET of the page, from 1 */
export function pageOffset(page: number): number {
    return (page - 1) * PAGE_SIZE;
}

/** @returns the page of the rows, with the total the query counted */
export function toPage<T>(rows: T[], page: number, total: number): Page<T> {
    return { rows, meta: { page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total } };
}

/** @returns the LIKE pattern of the texts that start with this one, case ignored: its wildcards escaped */
export function likePrefix(text: string): string {
    return `${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
