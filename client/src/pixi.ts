import { extend, type PixiReactElementProps } from "@pixi/react";
import { Viewport } from "pixi-viewport";
import { Container, Graphics, Sprite, Text } from "pixi.js";
// The overlay blend mode of the map's drag arrow
import "pixi.js/advanced-blend-modes";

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
