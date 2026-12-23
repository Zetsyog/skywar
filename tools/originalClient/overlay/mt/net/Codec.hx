package mt.net;

// Stand-in for Motion Twin's request codec, which is not in the archive.
// The offline (non-prod) client never talks to a server, so a pass-through is enough.
class Codec {
	var key : String;
	public function new( key:String ) { this.key = key; }
	public function run( s:String ) : String { return s; }
}
