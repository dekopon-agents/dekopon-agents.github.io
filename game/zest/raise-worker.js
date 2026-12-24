// Runs in a worker of its own: a course goes in, its land and garden come out.
import { parts, raise } from "./sim/raise.js";

onmessage = ({ data: { course, step } }) => {
    try {
        const made = raise(course, step);
        postMessage({ made }, parts(made));
    } catch (error) { postMessage({ error: String(error) }); }
};
