/** Metres a course that ends goes on for, straight, before its start and past its finish: room for the grid, and for whoever is over the line. */
export const RUNUP = 40, RUNOUT = 150;

/** Racing line through control points, measured in metres. It closes on itself unless it is open, which ends where the last point is. */
export class Route {
    constructor(points, open = false) {
        this.open = open;
        const n = points.length, raw = [], place = i => points[open ? Math.max(0, Math.min(n - 1, i)) : (i + n) % n];
        for (let i = 0; i < (open ? n - 1 : n); i++) {
            const [a, b, c, d] = [-1, 0, 1, 2].map(k => place(i + k));
            for (let j = 0; j < 40; j++) {
                const f = j / 40;
                const curve = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3);
                raw.push([curve(0), curve(1)]);
            }
        }
        if (open) raw.push(points[n - 1]);
        const steps = [0], pieces = open ? raw.length - 1 : raw.length;
        for (let i = 1; i <= pieces; i++) {
            const p = raw[i % raw.length], q = raw[i - 1];
            steps.push(steps[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
        }
        this.length = steps.at(-1);
        this.count = Math.round(this.length) + (open ? 1 : 0);
        this.step = this.length / (open ? this.count - 1 : this.count);
        this.x = new Float64Array(this.count);
        this.z = new Float64Array(this.count);
        this.yaw = new Float64Array(this.count);
        for (let i = 0, j = 0; i < this.count; i++) {
            const s = i * this.step;
            while (j < pieces - 1 && steps[j + 1] < s) j++;
            const f = Math.min(1, (s - steps[j]) / (steps[j + 1] - steps[j])), p = raw[j], q = raw[(j + 1) % raw.length];
            this.x[i] = p[0] + (q[0] - p[0]) * f;
            this.z[i] = p[1] + (q[1] - p[1]) * f;
        }
        for (let i = 0; i < this.count; i++) {
            const a = open ? Math.max(0, i - 1) : (i + this.count - 1) % this.count, b = open ? Math.min(this.count - 1, i + 1) : (i + 1) % this.count;
            this.yaw[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
        }
    }

    /** Point s metres along (wrapping, or straight on past an end), shifted right of travel by offset. */
    at(s, offset = 0, out = {}) {
        const f = this.open ? Math.max(0, Math.min(this.count - 1, s / this.step)) : ((s / this.step) % this.count + this.count) % this.count;
        const i = Math.floor(f), j = this.open ? Math.min(this.count - 1, i + 1) : (i + 1) % this.count, t = f - i, past = this.open ? s - f * this.step : 0;
        out.yaw = this.yaw[i] + wrap(this.yaw[j] - this.yaw[i]) * t;
        out.x = this.x[i] + (this.x[j] - this.x[i]) * t - Math.cos(out.yaw) * offset + Math.sin(out.yaw) * past;
        out.z = this.z[i] + (this.z[j] - this.z[i]) * t + Math.sin(out.yaw) * offset + Math.cos(out.yaw) * past;
        return out;
    }

    /** Distance along the line nearest a point, and how far right of it the point lies. */
    nearest(x, z, near, out = {}) {
        const wide = near === undefined, { count, open } = this;
        const middle = wide ? open ? count >> 1 : 0 : Math.round(near / this.step), reach = wide ? count / 2 : 40;
        let best = Infinity, at = 0;
        for (let k = -reach; k < reach + (open ? 1 : 0); k++) {
            const i = open ? Math.max(0, Math.min(count - 1, middle + Math.floor(k))) : ((middle + Math.floor(k)) % count + count) % count;
            const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
            if (d < best) { best = d; at = i; }
        }
        const yaw = this.yaw[at], dx = x - this.x[at], dz = z - this.z[at], s = at * this.step + dx * Math.sin(yaw) + dz * Math.cos(yaw);
        out.s = open ? Math.max(-RUNUP, Math.min(this.length + RUNOUT, s)) : (s % this.length + this.length) % this.length;
        out.offset = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
        // Past an end the line goes straight on.
        out.distance = open && (at === 0 || at === count - 1) ? Math.hypot(out.offset, s - out.s) : Math.sqrt(best);
        return out;
    }

    /** Signed metres from a to b: the short way round, if it goes round. */
    ahead(a, b) {
        if (this.open) return b - a;
        const d = ((b - a) % this.length + this.length) % this.length;
        return d > this.length / 2 ? d - this.length : d;
    }
}

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
