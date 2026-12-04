/**
 * How long the GPU takes to draw a frame, measured by the GPU itself: what
 * the frame rate can't tell, whether it's the GPU that holds a frame up, and
 * how much room it has left at the screen's refresh rate. It can count other
 * work on the GPU too (another tab, a video call), so it only checks the
 * frame rate, never overrules it. Only where the browser has the timer
 * (EXT_disjoint_timer_query_webgl2: Chrome, Edge and Firefox on most
 * machines); elsewhere the frame rate alone decides.
 */

/** Frames waiting for their time at most: past that, a frame isn't timed. */
const MOST_WAITING = 8;

export type GpuTimer = {
    /** Starts timing a frame's drawing. */
    begin: () => void;
    /**
     * Stops timing it; one that did extra work (`isUsual` false: shadows
     * drawn again) says nothing of the usual frame, and isn't counted.
     */
    end: (isUsual: boolean) => void;
    /** How long (ms) the frames took that are known since last asked. */
    collect: () => number[];
    dispose: () => void;
};

export function gpuTimer(gl: WebGL2RenderingContext): GpuTimer | null {
    const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');

    if (!extension) {
        return null;
    }

    const waiting: Array<{ query: WebGLQuery; isUsual: boolean }> = [];
    let timing: WebGLQuery | null = null;

    return {
        begin: () => {
            if (timing || waiting.length >= MOST_WAITING) {
                return;
            }

            timing = gl.createQuery();
            gl.beginQuery(extension.TIME_ELAPSED_EXT, timing);
        },
        end: (isUsual) => {
            if (!timing) {
                return;
            }

            gl.endQuery(extension.TIME_ELAPSED_EXT);
            waiting.push({ query: timing, isUsual });
            timing = null;
        },
        collect: () => {
            const times: number[] = [];
            // Something else had the GPU meanwhile (a sleep, another tab):
            // what's waiting can't be trusted.
            const isDisjoint = Boolean(
                gl.getParameter(extension.GPU_DISJOINT_EXT),
            );

            while (
                waiting.length > 0 &&
                gl.getQueryParameter(
                    waiting[0].query,
                    gl.QUERY_RESULT_AVAILABLE,
                )
            ) {
                const { query, isUsual } = waiting.shift()!;

                if (isUsual && !isDisjoint) {
                    times.push(
                        gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6,
                    );
                }

                gl.deleteQuery(query);
            }

            return times;
        },
        dispose: () => {
            for (const { query } of waiting) {
                gl.deleteQuery(query);
            }

            if (timing) {
                gl.endQuery(extension.TIME_ELAPSED_EXT);
                gl.deleteQuery(timing);
            }

            waiting.length = 0;
            timing = null;
        },
    };
}
