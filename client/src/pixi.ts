import { extend, type PixiReactElementProps } from "@pixi/react";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import { Viewport } from "pixi-viewport";

/**
 * Register the Pixi classes usable as JSX elements (<pixiSprite>, <viewport>, ...).
 * Imported once from index.tsx.
 */
extend({ Container, Graphics, Sprite, Text, Viewport });

declare module "@pixi/react" {
    interface PixiElements {
        viewport: PixiReactElementProps<typeof Viewport>;
    }
}
