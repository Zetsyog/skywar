import Player from "./Player";
import { SocketData } from "Common/Socket";

export interface ServerSocketData extends SocketData {
    player: Player | null;
}