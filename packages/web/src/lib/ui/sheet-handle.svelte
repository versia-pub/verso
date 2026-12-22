<!-- The grip at the top of a phone's bottom sheet, which `sheetDrag` moves it by. -->
<div class="sheet-handle" aria-hidden="true"></div>

<style>
@layer components {
    .sheet-handle {
        display: none;
        flex: none;
        place-items: center;
        block-size: 1.25rem;
        touch-action: none;

        &::after {
            content: "";
            inline-size: 36px;
            block-size: 4px;
            border-radius: var(--radius-pill);
            background: color-mix(in srgb, var(--muted) 45%, transparent);
        }

        @media (width < 43.75em) {
            display: grid;
        }
    }
}
</style>
