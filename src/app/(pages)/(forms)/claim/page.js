"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { FiFileText, FiGift, FiMail, FiMapPin, FiPhone, FiUser } from "react-icons/fi";
import { FaAngleRight } from "react-icons/fa";
import style from "./style.module.css";
import DetailsModal from "./modal/index";
import { submitClaim } from "@api/claims";
import { buildGiftItems } from "@api/promotionEligibility";
import useRecaptchaAction from "@hooks/useRecaptchaAction";
import {
    DeliveryAddressCard,
    PurchaseInformationCard,
    YourDetailsCard,
    useDeliveryAddressSection,
    usePurchaseInformationSection,
    useYourDetailsSection,
} from "@app/components/claim-form";

const defaultPromotion = {
    image: "",
    title: "",
    subtitle: "",
    giftItems: [],
    promotionPeriodLabel: "",
    promotionPeriod: "",
    purchaseDate: "",
    purchaseDateValue: "",
    imei: "",
    termsUrl: "/terms",
};

const isGiftAvailable = (gift) => Number(gift?.status ?? 0) === 0;
const isGiftVisible = (gift) => [0, 2].includes(Number(gift?.status ?? 0));
const isGiftOutOfStock = (gift) => Number(gift?.status ?? 0) === 2;

const getPromotionGiftItems = (promotion) => {
    if (promotion.gifts?.length) {
        return buildGiftItems(promotion.gifts, promotion.promotionId || promotion.promotion_id || promotion.id);
    }

    if (promotion.giftItems?.length) {
        return promotion.giftItems.map((giftItem) => ({
            ...giftItem,
            options: giftItem.options?.filter(isGiftVisible) || [],
        })).filter((giftItem) => giftItem.options.length > 0);
    }

    return [{
        id: "default-gift",
        name: promotion.giftName || promotion.gift || promotion.subtitle || "Included Gift",
        options: [{ id: "default-gift-option", label: promotion.giftOption || "Included" }],
    }];
};

const getInitialGiftOptions = (giftItems) => (
    Object.fromEntries(giftItems.map((giftItem) => [
        giftItem.id,
        giftItem.options.find(isGiftAvailable)?.id,
    ]))
);

const getGiftCombinations = (giftItems) => {
    const combinations = new Map();
    giftItems.forEach((item) => {
        const id = String(item.gift_comb ?? "").trim();
        if (!combinations.has(id)) combinations.set(id, { id, items: [] });
        combinations.get(id).items.push(item);
    });
    return Array.from(combinations.values(), (combination) => ({
        ...combination,
        available: combination.items.every((item) => item.options.some(isGiftAvailable)),
    }));
};

const normalizeSlug = (value) => {
    const slug = Array.isArray(value) ? value.join("/") : value;
    if (!slug) return "";

    try {
        return decodeURIComponent(slug).trim().replace(/^\/+|\/+$/g, "").toLowerCase();
    } catch {
        return String(slug).trim().replace(/^\/+|\/+$/g, "").toLowerCase();
    }
};

function TermsLink({ href, children }) {
    const termsHref = href || "/terms";
    const isExternalTerms = /^https?:\/\//i.test(termsHref);

    if (isExternalTerms) {
        return (
            <a href={termsHref} target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        );
    }

    return (
        <Link href={termsHref} target="_blank" rel="noopener noreferrer">
            {children}
        </Link>
    );
}

const appendClaimField = (formData, key, value) => {
    formData.append(key, value == null ? "" : String(value));
};

const buildClaimPayload = (data, recaptcha) => {
    const formData = new FormData();
    const imeiScreenshotFile = data.documents?.find((document) => document.label === "IMEI Screenshot")?.file;
    const proofOfPurchaseFile = data.documents?.find((document) => document.label === "Proof of Purchase")?.file;
    const giftAliases = (data.selectedGifts || []).map((gift) => (
        gift.alias || gift.label || gift.name || ""
    ));

    appendClaimField(formData, "promotion_id", data.promotion.promotionId || data.promotion.promotion_id || data.promotion.id);
    appendClaimField(formData, "imei", data.verifiedImei);
    appendClaimField(formData, "purchase_date", data.promotion.purchaseDateValue || data.verifiedPurchaseDate);
    appendClaimField(formData, "invoicenumber", data.invoiceNumber);
    if (proofOfPurchaseFile) {
        formData.append("receipt", proofOfPurchaseFile, proofOfPurchaseFile.name);
        appendClaimField(formData, "receipt_url", proofOfPurchaseFile.name);
    }
    if (imeiScreenshotFile) {
        formData.append("screenshot", imeiScreenshotFile, imeiScreenshotFile.name);
        appendClaimField(formData, "screenshot_url", imeiScreenshotFile.name);
    }
    appendClaimField(formData, "first_name", data.firstName);
    appendClaimField(formData, "last_name", data.lastName);
    appendClaimField(formData, "email", data.email);
    appendClaimField(formData, "contact", data.contact);
    appendClaimField(formData, "street", data.street);
    appendClaimField(formData, "suburb", data.suburb);
    appendClaimField(formData, "city", data.city);
    appendClaimField(formData, "postcode", data.postcode);
    appendClaimField(formData, "instructions", data.instructions || "");
    appendClaimField(formData, "gift_alias", JSON.stringify(giftAliases));
    appendClaimField(formData, "recaptcha_token", recaptcha?.token || "");
    appendClaimField(formData, "recaptcha_action", recaptcha?.action || "claim_submit");

    return formData;
};

export default function Claim() {
    const router = useRouter();
    const { slug: routeSlug } = useParams();
    const [selectedPromotion, setSelectedPromotion] = useState(defaultPromotion);
    const [isClaimReady, setIsClaimReady] = useState(false);
    const [claimAccessExpired, setClaimAccessExpired] = useState(false);
    const [modalShow, setModalShow] = useState(false);
    const [isReviewing, setIsReviewing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");
    const [submitResult, setSubmitResult] = useState(null);
    const [previewDocument, setPreviewDocument] = useState(null);
    const [isTermsAccepted, setIsTermsAccepted] = useState(false);
    const [termsError, setTermsError] = useState(false);
    const verifyRecaptcha = useRecaptchaAction();
    const claimInitializedRef = useRef(false);
    const claimHasLeftRef = useRef(false);
    const submitInFlightRef = useRef(false);
    const giftItems = getPromotionGiftItems(selectedPromotion);
    const giftCombinations = getGiftCombinations(giftItems);
    const [selectedGiftComb, setSelectedGiftComb] = useState(null);
    const [giftError, setGiftError] = useState("");
    const giftPanelRef = useRef(null);
    const selectedCombination = giftCombinations.find((combination) => combination.id === selectedGiftComb);
    const activeGiftItems = selectedCombination?.items || [];
    const canSelectGift = giftCombinations.length > 1 || activeGiftItems.some((giftItem) => giftItem.options.length > 1);
    const [selectedGiftOptions, setSelectedGiftOptions] = useState(() => (
        getInitialGiftOptions(getPromotionGiftItems(defaultPromotion))
    ));

    const handleGiftOptionSelect = (giftItemId, optionId) => {
        if (!activeGiftItems.some((item) => item.id === giftItemId && item.options.some((option) => (
            option.id === optionId && isGiftAvailable(option)
        )))) return;
        setGiftError("");
        setSelectedGiftOptions((currentOptions) => ({
            ...currentOptions,
            [giftItemId]: optionId,
        }));
    };

    const yourDetailsSection = useYourDetailsSection();
    const deliveryAddressSection = useDeliveryAddressSection();
    const purchaseInformationSection = usePurchaseInformationSection();

    const termsRef = useRef(null);
    const selectedGifts = activeGiftItems.map((giftItem) => {
        const selectedOption = giftItem.options.find((option) => (
            option.id === selectedGiftOptions[giftItem.id] && isGiftAvailable(option)
        ));
        if (!selectedOption) return null;

        return {
            name: giftItem.name,
            color: selectedOption?.color || "",
            alias: selectedOption?.alias || "",
            label: selectedOption?.label || "Included",
        };
    }).filter(Boolean);
    const isGiftSelectionValid = Boolean(selectedCombination?.available
        && selectedGifts.length === activeGiftItems.length);
    const selectedGiftLabels = selectedGifts.map((gift) => (
        gift.label !== "Included" ? `${gift.name} (${gift.label})` : gift.name
    ));

    const reviewData = {
        promotion: selectedPromotion,
        verifiedImei: selectedPromotion.imei,
        verifiedPurchaseDate: selectedPromotion.purchaseDate,
        selectedGifts,
        giftName: selectedGiftLabels.join(" + "),
        ...yourDetailsSection.getReviewData(),
        ...deliveryAddressSection.getReviewData(),
        ...purchaseInformationSection.getReviewData(),
    };

    useEffect(() => {
        const previousScrollRestoration = window.history.scrollRestoration;
        window.history.scrollRestoration = "manual";
        window.scrollTo({ top: 0, behavior: "auto" });

        return () => {
            window.history.scrollRestoration = previousScrollRestoration;
        };
    }, [routeSlug]);

    useEffect(() => {
        if (claimInitializedRef.current) return undefined;

        claimInitializedRef.current = true;
        const claimDraft = sessionStorage.getItem("oppoClaimDraft");
        if (!claimDraft) {
            setClaimAccessExpired(true);
            return undefined;
        }

        try {
            const parsedDraft = JSON.parse(claimDraft);
            const draftPromotion = parsedDraft.promotion || {};
            const promotionSlug = draftPromotion.slugUrl || draftPromotion.slug || "";

            if (normalizeSlug(routeSlug) && normalizeSlug(promotionSlug) !== normalizeSlug(routeSlug)) {
                setClaimAccessExpired(true);
                return undefined;
            }

            const nextPromotion = {
                ...defaultPromotion,
                ...draftPromotion,
                image: draftPromotion.image || draftPromotion.bannerUrl || draftPromotion.url || defaultPromotion.image,
                title: draftPromotion.campaignTitle || draftPromotion.title || defaultPromotion.title,
                subtitle: draftPromotion.description || draftPromotion.subtitle || draftPromotion.gift || defaultPromotion.subtitle,
                promotionPeriodLabel: draftPromotion.promotionPeriodLabel || defaultPromotion.promotionPeriodLabel,
                promotionPeriod: draftPromotion.promotionPeriod || draftPromotion.channel?.period || draftPromotion.date || defaultPromotion.promotionPeriod,
                purchaseDate: parsedDraft.purchaseDate || defaultPromotion.purchaseDate,
                purchaseDateValue: parsedDraft.purchaseDateValue || defaultPromotion.purchaseDateValue,
                imei: parsedDraft.imei || defaultPromotion.imei,
                termsUrl: draftPromotion.terms_url || defaultPromotion.termsUrl,
            };

            const nextGiftItems = getPromotionGiftItems(nextPromotion);
            setSelectedPromotion(nextPromotion);
            setSelectedGiftOptions(getInitialGiftOptions(nextGiftItems));
            setSelectedGiftComb(getGiftCombinations(nextGiftItems).find((combination) => combination.available)?.id ?? null);
            setIsClaimReady(true);
            sessionStorage.removeItem("oppoClaimDraft");
        } catch {
            setClaimAccessExpired(true);
        }
    }, [routeSlug]);

    useEffect(() => {
        if (!isClaimReady) return undefined;

        const handlePageHide = () => {
            claimHasLeftRef.current = true;
            sessionStorage.removeItem("oppoClaimDraft");
        };

        const handlePageShow = (event) => {
            if (claimHasLeftRef.current || event.persisted) {
                setIsClaimReady(false);
                setClaimAccessExpired(true);
            }
        };

        window.addEventListener("pagehide", handlePageHide);
        window.addEventListener("pageshow", handlePageShow);

        return () => {
            window.removeEventListener("pagehide", handlePageHide);
            window.removeEventListener("pageshow", handlePageShow);
        };
    }, [isClaimReady, router]);

    useEffect(() => {
        document.body.style.overflowY = modalShow || submitResult || isSubmitting ? "hidden" : "";

        return () => {
            document.body.style.overflowY = "";
        };
    }, [modalShow, submitResult, isSubmitting]);

    useEffect(() => {
        if (!claimAccessExpired) return;

        window.scrollTo({ top: 0, behavior: "auto" });
    }, [claimAccessExpired]);

    const handleModalOpen = () => {
        setModalShow(true);
        document.body.style.overflowY = "hidden";
    };

    const handleBackToEdit = () => {
        if (isSubmitting || submitInFlightRef.current) return;

        setIsReviewing(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const handleCancelSubmitResult = () => {
        submitInFlightRef.current = false;
        setSubmitResult(null);
        setSubmitError("");
    };

    const validateFields = () => {
        if (isSubmitting || submitInFlightRef.current) return;

        setTermsError(!isTermsAccepted);
        setGiftError(isGiftSelectionValid ? "" : "Please select an available gift combination.");

        const sectionResults = [
            { isValid: isGiftSelectionValid, firstInvalidRef: giftPanelRef },
            yourDetailsSection.validate(),
            deliveryAddressSection.validate(),
            purchaseInformationSection.validate(),
            { isValid: isTermsAccepted, firstInvalidRef: termsRef },
        ];

        const firstInvalid = sectionResults.find((result) => !result.isValid);

        if (firstInvalid) {
            firstInvalid.firstInvalidRef?.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }

        setIsReviewing(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const handleConfirmSubmit = async () => {
        if (isSubmitting || submitInFlightRef.current) return;
        if (!isGiftSelectionValid) {
            setSubmitError("Please select an available gift combination.");
            return;
        }

        submitInFlightRef.current = true;
        setIsSubmitting(true);
        setSubmitError("");

        try {
            const recaptcha = await verifyRecaptcha("claim_submit");

            if (!recaptcha?.disabled && !recaptcha?.token) {
                throw new Error("Security verification failed. Please try again.");
            }

            const response = await submitClaim(buildClaimPayload(reviewData, recaptcha), recaptcha);
            setSubmitResult(response);
            if (!response?.success) {
                submitInFlightRef.current = false;
            }
        } catch (error) {
            submitInFlightRef.current = false;
            setSubmitError(error?.message || "Unable to submit claim. Please try again.");
            console.error(error);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (claimAccessExpired) {
        return (
            <>
                <title>Verify Again | OPPO NZ Promotions</title>
                <main className={style.claimAccessNotice}>
                    <section>
                        <h1>Verification Required</h1>
                        <p>
                            This claim session has expired. Please verify your IMEI-1 and purchase date again before continuing.
                        </p>
                        <button type="button" className={style.primaryButton} onClick={() => router.replace("/")}>
                            Back to Home
                        </button>
                    </section>
                </main>
            </>
        );
    }

    if (!isClaimReady) return null;

    if (isReviewing) {
        return (
            <>
                <title>Review Your Claim | OPPO NZ Promotions</title>
                <ReviewClaimPage
                    data={reviewData}
                    onBack={handleBackToEdit}
                    onConfirm={handleConfirmSubmit}
                    isSubmitting={isSubmitting}
                    submitError={submitError}
                    onPreviewDocument={setPreviewDocument}
                />
                {isSubmitting && <ClaimSubmittingModal />}
                {previewDocument && (
                    <DocumentPreviewModal
                        document={previewDocument}
                        onClose={() => setPreviewDocument(null)}
                    />
                )}
                {submitResult && (
                    <ClaimSuccessModal
                        result={submitResult}
                        onBackHome={() => router.replace("/")}
                        onCancel={handleCancelSubmitResult}
                    />
                )}
            </>
        );
    }

    return (
        <>
            <title>Claim | OPPO NZ Promotions</title>
            <main className={style.claimPage}>
                <section className={style.heroTitle}>
                    <h1>Redeem Your Gift</h1>
                    <p>Complete your details to submit your claim.</p>
                    <small>* Required fields</small>
                </section>

                <form className={style.claimForm}>
                    <section className={style.formSection}>
                        <h2>Your Promotion</h2>
                        <div className={style.promotionCard}>
                            <div className={style.promotionMedia}>
                                {selectedPromotion.image && (
                                    <Image
                                        src={selectedPromotion.image}
                                        alt={selectedPromotion.title}
                                        width={260}
                                        height={260}
                                        quality={100}
                                        unoptimized={selectedPromotion.image.startsWith("http")}
                                        className={style.promotionImage}
                                        priority
                                    />
                                )}
                                <button type="button" className={style.detailsButton} onClick={handleModalOpen}>
                                    View Details
                                    <FaAngleRight />
                                </button>
                            </div>
                            <div className={style.promotionInfo}>
                                <h3>{selectedPromotion.title}</h3>
                                <p>{selectedPromotion.subtitle}</p>
                                <dl>
                                    {selectedPromotion.promotionPeriod && (
                                        <div>
                                            <dt>{selectedPromotion.promotionPeriodLabel || "Promotion Period:"}</dt>
                                            <dd>{selectedPromotion.promotionPeriod}</dd>
                                        </div>
                                    )}
                                    <div>
                                        <dt>Purchase Date:</dt>
                                        <dd>{selectedPromotion.purchaseDate}</dd>
                                    </div>
                                    <div>
                                        <dt>IMEI-1:</dt>
                                        <dd>{selectedPromotion.imei}</dd>
                                    </div>
                                </dl>
                            </div>
                        </div>
                        <div className={style.giftOptionPanel} ref={giftPanelRef}>
                            <p>{canSelectGift ? "Choose Your Gift *" : "Selected Gift *"}</p>
                            {giftCombinations.length > 1 && (
                                <fieldset className={style.giftCombinations}>
                                    <legend>Gift Combination *</legend>
                                    {giftCombinations.map((combination, index) => (
                                        <label className={style.giftCombination} key={combination.id}>
                                            <input
                                                type="radio"
                                                name="gift-combination"
                                                value={combination.id}
                                                checked={selectedGiftComb === combination.id}
                                                disabled={!combination.available}
                                                onChange={() => {
                                                    setSelectedGiftComb(combination.id);
                                                    setGiftError("");
                                                }}
                                            />
                                            <span>
                                                Option {index + 1}: {combination.items.map((item) => item.name).join(" + ")}
                                                {!combination.available && " (Out of stock)"}
                                            </span>
                                        </label>
                                    ))}
                                </fieldset>
                            )}
                            {giftError && <span className={style.inlineFieldError} role="alert">{giftError}</span>}
                            <div className={style.giftItems}>
                                {(selectedCombination ? activeGiftItems : giftCombinations.length === 1 ? giftItems : []).map((giftItem) => {
                                    const itemCanSelect = giftItem.options.filter(isGiftAvailable).length > 1;
                                    return (
                                        <div className={style.giftItem} key={giftItem.id}>
                                            <strong>{giftItem.name}</strong>
                                            <div className={style.giftOptionButtons}>
                                                {giftItem.options.map((option) => {
                                                    const isOutOfStock = isGiftOutOfStock(option);
                                                    const isSelected = selectedGiftOptions[giftItem.id] === option.id && isGiftAvailable(option);

                                                    return (
                                                        <button
                                                            key={option.id}
                                                            type="button"
                                                            className={`${style.giftOptionButton} ${isSelected ? style.giftOptionButtonActive : ""} ${isOutOfStock ? style.giftOptionButtonOutOfStock : ""}`}
                                                            onClick={() => handleGiftOptionSelect(giftItem.id, option.id)}
                                                            disabled={isOutOfStock || !itemCanSelect}
                                                            aria-pressed={isSelected}
                                                            aria-label={isOutOfStock ? `${option.label} out of stock` : option.label}
                                                            title={isOutOfStock ? "Out of stock" : undefined}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </section>

                    <YourDetailsCard fields={yourDetailsSection.fields} />

                    <DeliveryAddressCard fields={deliveryAddressSection.fields} />

                    <PurchaseInformationCard fields={purchaseInformationSection.fields} />

                    <section className={style.formSection} ref={termsRef}>
                        <h2>Declaration</h2>
                        <label className={style.declarationRow}>
                            <input
                                type="checkbox"
                                checked={isTermsAccepted}
                                onChange={(event) => {
                                    setIsTermsAccepted(event.target.checked);
                                    setTermsError(false);
                                }}
                            />
                            <span>
                                I agree to the <TermsLink href={selectedPromotion.termsUrl}>Terms and Conditions of Promotions</TermsLink> *
                            </span>
                        </label>
                        {termsError && <p className={style.inlineFieldError}>Required</p>}
                    </section>

                    <div className={style.claimActions}>
                        <button type="button" className={style.secondaryButton} onClick={() => router.back()}>
                            Back
                        </button>
                        <button
                            type="button"
                            className={style.primaryButton}
                            onClick={validateFields}
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? "Submitting" : "Next"}
                        </button>
                    </div>
                </form>
            </main>
            {modalShow && <DetailsModal promotion={selectedPromotion} setModalShow={setModalShow} />}
        </>
    );
}

function ReviewClaimPage({ data, onBack, onConfirm, isSubmitting, submitError, onPreviewDocument }) {
    return (
        <main className={style.reviewPage}>
            <section className={style.reviewHero}>
                <h1>Review Your Claim</h1>
                <p>Please check your details carefully before confirming your claim.</p>
            </section>

            <div className={style.reviewFlow}>
                <section className={style.giftReviewCard}>
                    <div className={style.reviewCardTitleRow}>
                        <h2><FiGift />Your Gift</h2>
                    </div>
                    <strong>{data.giftName}</strong>
                    <p>This is the gift that will be sent once your claim is approved.</p>
                </section>

                <section className={style.reviewInfoCard}>
                    <h2>Contact Details</h2>
                    <div className={style.contactSummary}>
                        <InfoPair icon={<FiUser />} label="Full Name:" value={data.fullName} />
                        <InfoPair icon={<FiPhone />} label="Mobile Number:" value={data.mobileNumber} />
                    </div>
                    <div className={style.emailFeature}>
                        <span><FiMail /></span>
                        <div>
                            <p>Email Address</p>
                            <strong>{data.email}</strong>
                            <small>Claim updates will be sent to this email.</small>
                        </div>
                    </div>
                </section>

                <section className={style.reviewInfoCard}>
                    <h2>Delivery Address</h2>
                    <div className={style.addressFeature}>
                        <span><FiMapPin /></span>
                        <div>
                            {data.addressLines.map((line) => (
                                <strong key={line}>{line}</strong>
                            ))}
                            <small>Please make sure this is the correct delivery address for your gift.</small>
                        </div>
                    </div>
                </section>

                <section className={style.reviewInfoCard}>
                    <h2>Purchase Documents</h2>
                    <div className={style.documentList}>
                        {data.documents.map((document) => (
                            <div className={style.documentRow} key={document.label}>
                                <FiFileText />
                                <p>{document.label}</p>
                                <span>{document.fileName || "Not provided"}</span>
                                <button
                                    type="button"
                                    onClick={() => onPreviewDocument(document)}
                                    disabled={!document.file}
                                >
                                    View
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            <div className={style.reviewBottomBar}>
                <p>Please confirm your gift, email and delivery address carefully.</p>
                {submitError && <p className={style.submitError}>{submitError}</p>}
                <div>
                    <button type="button" className={style.secondaryButton} onClick={onBack} disabled={isSubmitting}>
                        Back to Edit
                    </button>
                    <button type="button" className={style.primaryButton} onClick={onConfirm} disabled={isSubmitting}>
                        {isSubmitting ? "Submitting" : "Confirm & Submit"}
                    </button>
                </div>
            </div>
        </main>
    );
}

function ClaimSubmittingModal() {
    return (
        <div className={style.claimSuccessOverlay} role="dialog" aria-modal="true" aria-labelledby="claim-submitting-title">
            <section className={`${style.claimSuccessModal} ${style.claimSubmittingModal}`}>
                <span className={style.claimSubmittingSpinner} aria-hidden="true" />
                <h2 id="claim-submitting-title">Submitting your claim</h2>
                <p>Please keep this page open while we upload your documents and submit your claim.</p>
            </section>
        </div>
    );
}

function ClaimSuccessModal({ result, onBackHome, onCancel }) {
    const isSuccess = Boolean(result?.success);
    const claim = result?.data || {};
    const claimId = claim.claim_id || claim.claimId || "";
    const giftName = claim.gift_name || claim.giftName || claim.gift || "";

    return (
        <div className={style.claimSuccessOverlay} role="dialog" aria-modal="true" aria-labelledby="claim-success-title">
            <section className={style.claimSuccessModal}>
                <h2 id="claim-success-title" className={isSuccess ? style.claimSuccessTitle : ""}>
                    {isSuccess ? "Claim submitted successfully" : "Submission Failed"}
                </h2>
                {isSuccess ? (
                    <div className={style.claimSuccessMessage}>
                        <p>Thank you. We have received your claim.</p>
                        <dl>
                            <div>
                                <dt>Claim Reference:</dt>
                                <dd>{claimId}</dd>
                            </div>
                            <div>
                                <dt>Selected gift:</dt>
                                <dd>{giftName}</dd>
                            </div>
                        </dl>
                        <p>Your claim is now pending review. Please refer to the confirmation email for additional information.</p>
                        <p>If you do not receive the confirmation email shortly, please check your spam or junk folder.</p>
                        <p>
                            For any questions, please contact us via email:{" "}
                            <a href="mailto:service@oppomobile.nz">service@oppomobile.nz</a>.
                        </p>
                    </div>
                ) : (
                    <p>{result?.message || "Submission failed. Please check your details and submit again."}</p>
                )}
                <button type="button" className={style.primaryButton} onClick={isSuccess ? onBackHome : onCancel}>
                    {isSuccess ? "Back to Home" : "Cancel"}
                </button>
            </section>
        </div>
    );
}

function DocumentPreviewModal({ document: previewDocument, onClose }) {
    const [fileUrl, setFileUrl] = useState("");
    const fileType = previewDocument.file?.type || "";
    const isImage = fileType.startsWith("image/");
    const isPdf = fileType === "application/pdf";

    useEffect(() => {
        if (!previewDocument.file) return undefined;

        const nextFileUrl = URL.createObjectURL(previewDocument.file);
        setFileUrl(nextFileUrl);
        window.document.body.style.overflowY = "hidden";

        return () => {
            URL.revokeObjectURL(nextFileUrl);
            window.document.body.style.overflowY = "";
        };
    }, [previewDocument.file]);

    return (
        <div className={style.documentPreviewOverlay}>
            <div className={style.documentPreviewModal} role="dialog" aria-modal="true" aria-labelledby="document-preview-title">
                <button type="button" className={style.documentPreviewClose} onClick={onClose} aria-label="Close document preview">
                    &times;
                </button>

                <div className={style.documentPreviewHeader}>
                    <h2 id="document-preview-title">{previewDocument.label}</h2>
                    <p>{previewDocument.fileName}</p>
                </div>

                <div className={style.documentPreviewBody}>
                    {isImage && fileUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={fileUrl} alt={previewDocument.fileName} />
                    )}

                    {isPdf && fileUrl && (
                        <iframe src={fileUrl} title={previewDocument.fileName} />
                    )}

                    {!isImage && !isPdf && (
                        <p>Preview is not available for this file type.</p>
                    )}
                </div>
            </div>
        </div>
    );
}

function InfoPair({ icon, label, value }) {
    return (
        <div className={style.infoPair}>
            {icon}
            <span>{label}</span>
            <strong>{value || "Not provided"}</strong>
        </div>
    );
}

