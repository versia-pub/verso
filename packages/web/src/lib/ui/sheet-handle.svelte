<!-- The grip at the top of a phone's bottom sheet, which `sheetDrag` moves it by. -->
<div class="sheet-handle" aria-hidden="true"></div>

<style>
@layer components {
    .sheet-handle {
        --sheet-handle-size: 1.25rem;

        display: none;
        flex: none;
        place-items: center;
        block-size: var(--sheet-handle-size);
        touch-action: none;

        &::after {
            content: "";
            inline-size: 36px;
            block-size: 4px;
            border-radius: var(--radius-pill);
            background: var(--border);

            @media (forced-colors: active) {
                background: CanvasText;
            }
        }

        @media (width < 43.75em) {
            display: grid;
        }
    }
}
</style>
