/** Closed racing line through control points, measured in metres. */
export class Route {
    constructor(points) {
        const n = points.length, raw = [];
        for (let i = 0; i < n; i++) {
            const [a, b, c, d] = [-1, 0, 1, 2].map(k => points[(i + k + n) % n]);
            for (let j = 0; j < 40; j++) {
                const f = j / 40;
                const curve = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3);
                raw.push([curve(0), curve(1)]);
            }
        }
        const steps = [0];
        for (let i = 1; i <= raw.length; i++) {
            const p = raw[i % raw.length], q = raw[i - 1];
            steps.push(steps[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
        }
        this.length = steps.at(-1);
        this.count = Math.round(this.length);
        this.step = this.length / this.count;
        this.x = new Float64Array(this.count);
        this.z = new Float64Array(this.count);
        this.yaw = new Float64Array(this.count);
        for (let i = 0, j = 0; i < this.count; i++) {
            const s = i * this.step;
            while (steps[j + 1] < s) j++;
            const f = (s - steps[j]) / (steps[j + 1] - steps[j]), p = raw[j], q = raw[(j + 1) % raw.length];
            this.x[i] = p[0] + (q[0] - p[0]) * f;
            this.z[i] = p[1] + (q[1] - p[1]) * f;
        }
        for (let i = 0; i < this.count; i++) {
            const a = (i + this.count - 1) % this.count, b = (i + 1) % this.count;
            this.yaw[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
        }
    }

    /** Point s metres along (wrapping), shifted right of travel by offset. */
    at(s, offset = 0, out = {}) {
        const f = ((s / this.step) % this.count + this.count) % this.count;
        const i = Math.floor(f), j = (i + 1) % this.count, t = f - i;
        out.yaw = this.yaw[i] + wrap(this.yaw[j] - this.yaw[i]) * t;
        out.x = this.x[i] + (this.x[j] - this.x[i]) * t - Math.cos(out.yaw) * offset;
        out.z = this.z[i] + (this.z[j] - this.z[i]) * t + Math.sin(out.yaw) * offset;
        return out;
    }

    /** Distance along the line nearest a point, and how far right of it the point lies. */
    nearest(x, z, near, out = {}) {
        const wide = near === undefined;
        const middle = wide ? 0 : Math.round(near / this.step), reach = wide ? this.count / 2 : 40;
        let best = Infinity, at = 0;
        for (let k = -reach; k < reach; k++) {
            const i = ((middle + Math.floor(k)) % this.count + this.count) % this.count;
            const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
            if (d < best) { best = d; at = i; }
        }
        const yaw = this.yaw[at], dx = x - this.x[at], dz = z - this.z[at];
        out.s = ((at * this.step + dx * Math.sin(yaw) + dz * Math.cos(yaw)) % this.length + this.length) % this.length;
        out.offset = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
        out.distance = Math.sqrt(best);
        return out;
    }

    /** Signed metres from a to b the short way round. */
    ahead(a, b) {
        const d = ((b - a) % this.length + this.length) % this.length;
        return d > this.length / 2 ? d - this.length : d;
    }
}

export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
