import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

type Flake = {
    x: number;
    y: number;
    size: number;
    speed: number;
    drift: number;
};

const flakeCount = 90;

/**
 * Square pixel snow falling behind the page. It stays still for anyone who asks
 * the system for reduced motion.
 */
export function Snowfall() {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');

        if (!canvas || !context || prefersReducedMotion()) {
            return;
        }

        const flakes: Flake[] = Array.from({ length: flakeCount }, () => ({
            x: Math.random(),
            y: Math.random(),
            size: Math.random() < 0.3 ? 4 : 2,
            speed: Math.random() * 0.25 + 0.12,
            drift: Math.random() * 6,
        }));

        let frame = 0;
        let last = performance.now();

        const step = (now: number) => {
            const elapsed = Math.min(0.05, (now - last) / 1000);
            last = now;

            if (
                canvas.width !== window.innerWidth ||
                canvas.height !== window.innerHeight
            ) {
                canvas.width = window.innerWidth;
                canvas.height = window.innerHeight;
            }

            context.clearRect(0, 0, canvas.width, canvas.height);
            context.fillStyle = '#f4ecd8';

            for (const flake of flakes) {
                flake.y += flake.speed * elapsed * 0.6;
                flake.drift += elapsed;

                if (flake.y > 1.02) {
                    flake.y = -0.02;
                    flake.x = Math.random();
                }

                context.fillRect(
                    Math.round(
                        flake.x * canvas.width + Math.sin(flake.drift) * 12,
                    ),
                    Math.round(flake.y * canvas.height),
                    flake.size,
                    flake.size,
                );
            }

            frame = requestAnimationFrame(step);
        };

        frame = requestAnimationFrame(step);

        return () => cancelAnimationFrame(frame);
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 size-full opacity-85"
        />
    );
}
