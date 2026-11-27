"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";
import style from "./style.module.css";
import HolidayNotice from "./HolidayNotice";

export default function HomeAnnouncement({ enabled = true, imageSrc = "", imageAlt }) {
    const dialogRef = useRef(null);
    const [mounted, setMounted] = useState(false);
    const [image, setImage] = useState(null);
    const [dismissedSrc, setDismissedSrc] = useState(null);
    const isOpen = Boolean(mounted && enabled && dismissedSrc !== imageSrc
        && (!imageSrc || image?.src === imageSrc));

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!imageSrc) return undefined;

        // Wait for a valid image before opening or locking the page.
        const loader = new window.Image();
        loader.onload = () => {
            if (loader.naturalWidth && loader.naturalHeight) {
                setImage({ src: imageSrc, width: loader.naturalWidth, height: loader.naturalHeight });
            }
        };
        loader.onerror = () => setImage(null);
        loader.src = imageSrc;

        return () => {
            loader.onload = null;
            loader.onerror = null;
        };
    }, [imageSrc]);

    useEffect(() => {
        if (!isOpen) return undefined;

        const dialog = dialogRef.current;
        const previousFocus = document.activeElement;
        const scrollY = window.scrollY;
        const body = document.body;
        const root = document.documentElement;
        const previousRootOverflow = root.style.overflow;
        const previousBodyStyles = {
            overflow: body.style.overflow,
            position: body.style.position,
            top: body.style.top,
            width: body.style.width,
        };

        dialog.showModal();
        root.style.overflow = "hidden";
        Object.assign(body.style, {
            overflow: "hidden",
            position: "fixed",
            top: `-${scrollY}px`,
            width: "100%",
        });

        return () => {
            dialog.close();
            root.style.overflow = previousRootOverflow;
            Object.assign(body.style, previousBodyStyles);
            window.scrollTo({ top: scrollY, behavior: "instant" });
            if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return createPortal(
        <dialog
            ref={dialogRef}
            className={style.announcement}
            aria-label={imageAlt || "Promotions announcement"}
            onCancel={(event) => event.preventDefault()}
        >
            <div className={style.content}>
                <button
                    type="button"
                    className={style.closeButton}
                    onClick={() => setDismissedSrc(imageSrc)}
                    aria-label="Close announcement"
                    title="Close"
                >
                    <FiX aria-hidden="true" />
                </button>
                {imageSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        className={style.image}
                        src={image.src}
                        alt={imageAlt || "OPPO Promotions announcement"}
                        width={image.width}
                        height={image.height}
                        onError={() => setImage(null)}
                    />
                ) : (
                    <HolidayNotice />
                )}
            </div>
        </dialog>,
        document.body
    );
}
