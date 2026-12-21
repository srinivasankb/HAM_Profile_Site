import { useCallback, useEffect, useRef, useState } from 'react';

function readCompassHeading(event) {
    if (typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)) {
        return ((event.webkitCompassHeading % 360) + 360) % 360;
    }
    if (event.absolute && event.alpha != null && !Number.isNaN(event.alpha)) {
        return ((360 - event.alpha) % 360 + 360) % 360;
    }
    return null;
}

/**
 * Device compass heading in degrees clockwise from true north (0–360).
 * Requires a user gesture to call enable() on iOS.
 */
export function useDeviceCompass() {
    const [heading, setHeading] = useState(null);
    const [active, setActive] = useState(false);
    const [error, setError] = useState('');
    const [supported, setSupported] = useState(false);
    const listenerRef = useRef(null);

    useEffect(() => {
        setSupported(typeof window !== 'undefined' && 'DeviceOrientationEvent' in window);
    }, []);

    const detach = useCallback(() => {
        if (listenerRef.current) {
            window.removeEventListener('deviceorientation', listenerRef.current);
            window.removeEventListener('deviceorientationabsolute', listenerRef.current);
            listenerRef.current = null;
        }
        setActive(false);
        setHeading(null);
    }, []);

    const enable = useCallback(async () => {
        setError('');
        try {
            const Orientation = window.DeviceOrientationEvent;
            if (!Orientation) {
                setError('Compass not supported on this device');
                return false;
            }
            if (typeof Orientation.requestPermission === 'function') {
                const permission = await Orientation.requestPermission();
                if (permission !== 'granted') {
                    setError('Compass permission denied');
                    return false;
                }
            }
            detach();
            const onOrientation = (event) => {
                const h = readCompassHeading(event);
                if (h != null) setHeading(h);
            };
            listenerRef.current = onOrientation;
            window.addEventListener('deviceorientation', onOrientation, true);
            window.addEventListener('deviceorientationabsolute', onOrientation, true);
            setActive(true);
            return true;
        } catch {
            setError('Could not enable compass');
            return false;
        }
    }, [detach]);

    const toggle = useCallback(async () => {
        if (active) {
            detach();
            return false;
        }
        return enable();
    }, [active, detach, enable]);

    useEffect(() => () => detach(), [detach]);

    return { heading, active, error, supported, enable, disable: detach, toggle };
}

export function useMediaQuery(query) {
    const [matches, setMatches] = useState(() =>
        typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
    );

    useEffect(() => {
        const mq = window.matchMedia(query);
        const onChange = () => setMatches(mq.matches);
        onChange();
        mq.addEventListener('change', onChange);
        window.addEventListener('resize', onChange);
        return () => {
            mq.removeEventListener('change', onChange);
            window.removeEventListener('resize', onChange);
        };
    }, [query]);

    return matches;
}