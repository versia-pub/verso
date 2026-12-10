import type { EmojiSuggestion } from "./suggestions.ts";

/** The field a post is written in: the rich editor or the Markdown textarea. */
export type PostField = {
    /** Puts the cursor in the field. */
    focus(): void;
    /** Whether the field has focus. */
    hasFocus(): boolean;
    /** Inserts `emoji` at the cursor in place of the selection, and returns whether it could. */
    insertEmoji(emoji: EmojiSuggestion): boolean;
    /** Replaces the text and forgets its undo history. */
    setMarkdown(markdown: string): void;
};
