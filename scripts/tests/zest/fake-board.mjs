// The server's side of voice chat, as its PROTOCOL.md has it, for tests that have no server.
export class Board {
    constructor() { this.voices = []; this.count = 0; this.said = []; }

    /** A socket has opened. send takes text. Gives back what hears it, and what to call when it closes. */
    open(send) {
        const me = { id: null, seat: null, tell: what => send(JSON.stringify(what)) };
        return {
            me,
            hear: text => {
                const told = JSON.parse(text);
                this.said.push(told);
                if (told.t === "hello") {
                    const seat = Number(told.token);
                    if (!Number.isInteger(seat)) return me.tell({ t: "bye", why: "no_seat" });
                    Object.assign(me, { id: String.fromCharCode(97 + this.count++).repeat(8), seat });
                    me.tell({ t: "welcome", v: 1, id: me.id, seat, ice: [] });
                    this.voices.push(me);
                    this.announce();
                } else if (told.t === "signal") this.voices.find(v => v.id === told.to)?.tell({ t: "signal", from: me.id, seat: me.seat, body: told.body });
            },
            gone: () => { if (this.voices.includes(me)) { this.voices = this.voices.filter(v => v !== me); this.announce(); } }
        };
    }

    announce() { for (const voice of this.voices) voice.tell({ t: "voices", voices: this.voices.map(({ id, seat }) => ({ id, seat })) }); }
}
