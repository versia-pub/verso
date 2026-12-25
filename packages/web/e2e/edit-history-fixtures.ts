import type { Locator, Page } from "@playwright/test";
import { expect, post } from "./fixtures.ts";
import { postWith } from "./post-menu-fixtures.ts";

type Text = {
    status: string;
    spoiler_text?: string;
    content_type?: string;
    media_ids?: string[];
    poll?: { options: string[]; expires_in: number; multiple?: boolean };
};

/** Posts the first of `texts` and edits it to each of the others, through the API. */
export const posted = async (
    page: Page,
    token: string,
    texts: readonly [Text, ...Text[]],
): Promise<string> => {
    const [{ status, ...options }, ...edits] = texts;
    const { id } = await post(page, token, status, options);
    for (const data of edits) {
        const response = await page.request.put(`/api/v1/statuses/${id}`, {
            headers: { Authorization: `Bearer ${token}` },
            data,
        });
        expect(response.ok(), await response.text()).toBe(true);
    }

    return id;
};

export const marker = (page: Page, text: string): Locator =>
    postWith(page, text).getByRole("button", { name: "Edited, show history" });

export const historyDialog = (page: Page): Locator =>
    page.getByRole("dialog", { name: "Edit history" });

export const openHistory = async (page: Page, text: string): Promise<Locator> => {
    await marker(page, text).click();
    const dialog = historyDialog(page);
    await expect(dialog).toBeVisible();

    return dialog;
};

export const versionsOf = (dialog: Locator): Locator => dialog.locator(".history-dialog__version");
