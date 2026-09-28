"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FaArrowRight } from "react-icons/fa";
import style from "./style.module.css";

const ONLINE_STORES = [
  { name: "OPPO", logo: "/imgs/logo1.png" },
];

export default function BuyNowModal() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        className={style.buyButton}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <span>BUY NOW</span>
        <FaArrowRight aria-hidden="true" />
      </button>

      {isOpen && createPortal(
        <div className={style.buyModalOverlay} role="presentation">
          <div
            className={style.buyModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="findx10-buy-now-title"
          >
            <button
              type="button"
              className={style.buyModalClose}
              aria-label="Close buy now modal"
              onClick={() => setIsOpen(false)}
            >
              ×
            </button>
            <div className={style.buyModalContent}>
              <h2 id="findx10-buy-now-title" className={style.buyModalTitle}>
                Online Store
              </h2>
              <div className={style.storeGrid} aria-label="Online store options">
                {ONLINE_STORES.map((store) => (
                  <button type="button" className={style.storeCard} key={store.name}>
                    {store.logo ? (
                      <img
                        className={style.storeLogo}
                        src={store.logo}
                        alt={store.name}
                      />
                    ) : (
                      <span>{store.name}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
