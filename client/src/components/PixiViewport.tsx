import { Stage, Container, Sprite, PixiComponent, useApp, useTick } from "@pixi/react";
import { Viewport as PixiViewport } from 'pixi-viewport'
import * as PIXI from "pixi.js";


export interface ViewportProps {
    width: number;
    height: number;
    worldWidth: number;
    worldHeight: number;
    children?: React.ReactNode;
    plugins?: string[];
}

export interface PixiComponentViewportProps extends ViewportProps {
    app: PIXI.Application;
}
// create and instantiate the viewport component
// we share the ticker and interaction from app
const PixiComponentViewport = PixiComponent("Viewport", {
    create: (props: PixiComponentViewportProps) => {
        const events = new PIXI.EventSystem(props.app.renderer);
        events.domElement = props.app.renderer.view as any;

        let viewport = new PixiViewport({
            screenWidth: props.width,
            screenHeight: props.height,
            worldWidth: props.worldWidth,
            worldHeight: props.worldHeight,
            ticker: props.app.ticker,
            events: events
        });

        viewport.drag().pinch().wheel().clampZoom({ minScale: 1, maxScale: 2 }).clamp({ direction: "all", underflow: "center" });

        return viewport;
    },
    willUnmount: (instance) => {
        instance.options.noTicker = true;
        instance.destroy({ children: true, texture: true, baseTexture: true })
    }
});

const Viewport = (props: ViewportProps) => {
    const app = useApp();
    return <PixiComponentViewport app={app} {...props} />;
};

export default Viewport;