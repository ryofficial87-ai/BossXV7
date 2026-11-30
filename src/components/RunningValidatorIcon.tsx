import {useEffect, useRef} from 'react';

interface RunningValidatorIconProps {
  isRunning: boolean;
}

export function RunningValidatorIcon({isRunning}: RunningValidatorIconProps) {
  const bodyRef = useRef<SVGGElement | null>(null);
  const legFrontRef = useRef<SVGPathElement | null>(null);
  const legBackRef = useRef<SVGPathElement | null>(null);
  const armFrontRef = useRef<SVGPathElement | null>(null);
  const armBackRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const resetPose = () => {
      bodyRef.current?.removeAttribute('transform');
      legFrontRef.current?.removeAttribute('transform');
      legBackRef.current?.removeAttribute('transform');
      armFrontRef.current?.removeAttribute('transform');
      armBackRef.current?.removeAttribute('transform');
    };

    if (!isRunning) {
      resetPose();
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    // ~2.4 full running cycles per second for a brisk, clearly visible stride
    const radPerSec = Math.PI * 2 * 2.4;

    const animate = (now: number) => {
      const elapsedSec = (now - startTime) / 1000;
      const phase = elapsedSec * radPerSec;
      const stride = Math.sin(phase);
      const bobY = -1.7 * Math.abs(Math.cos(phase));

      const legFrontAngle = stride * 28 + 14; // -14deg .. +42deg
      const legBackAngle = -stride * 31 - 13; // -44deg .. +18deg
      const armFrontAngle = -stride * 30 + 6; // -24deg .. +36deg
      const armBackAngle = stride * 28 - 7; // -35deg .. +21deg

      bodyRef.current?.setAttribute(
        'transform',
        `translate(0 ${bobY.toFixed(2)}) rotate(4 12 12)`
      );
      legFrontRef.current?.setAttribute(
        'transform',
        `rotate(${legFrontAngle.toFixed(1)} 11 14)`
      );
      legBackRef.current?.setAttribute(
        'transform',
        `rotate(${legBackAngle.toFixed(1)} 11 14)`
      );
      armFrontRef.current?.setAttribute(
        'transform',
        `rotate(${armFrontAngle.toFixed(1)} 13.5 8.5)`
      );
      armBackRef.current?.setAttribute(
        'transform',
        `rotate(${armBackAngle.toFixed(1)} 13.5 8.5)`
      );

      frameId = window.requestAnimationFrame(animate);
    };

    frameId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frameId);
      resetPose();
    };
  }, [isRunning]);

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 overflow-visible"
    >
      <g ref={bodyRef}>
        <circle cx="15" cy="5" r="2" />
        {/* Back Arm */}
        <path ref={armBackRef} d="M13.5 8.5 10 9.5 7 12" />
        {/* Front Arm */}
        <path ref={armFrontRef} d="M13.5 8.5 15.5 11 18.5 11.5" />
        {/* Torso */}
        <path d="M13.5 8.5 11 14" />
        {/* Front Leg */}
        <path ref={legFrontRef} d="m11 14 4 2.5-1 4.5" />
        {/* Back Leg */}
        <path ref={legBackRef} d="m11 14-3.5 3.5-3 .5" />
      </g>
    </svg>
  );
}
