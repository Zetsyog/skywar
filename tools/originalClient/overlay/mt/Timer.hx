package mt;

// Stand-in for mt.Timer, missing from the published mt libs.
// The game client never calls update(), so the frame-time modifier stays 1.
class Timer {
	public static var tmod : Float = 1.0;
	public static function update() {}
}
