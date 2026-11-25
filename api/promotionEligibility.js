import { fetchHomePromos } from "./homePromos";

const VERIFY_ELIGIBILITY_ENDPOINT = "/api/backend/promotions/verify-imei-purchase";

const isGiftVisible = (gift) => [0, 2].includes(Number(gift?.status ?? 0));

export const buildGiftItems = (gifts, promotionId) => {
    const groups = new Map();

    gifts.filter(isGiftVisible).forEach((gift) => {
        const name = gift.name || "Gift";
        const nameKey = name.trim().toLowerCase();
        const giftComb = String(gift.gift_comb ?? "").trim();
        const groupKey = JSON.stringify([giftComb, nameKey]);
        const color = gift.color || "";
        const colorKey = color.trim().toLowerCase() || "included";
        const status = Number(gift.status ?? 0);

        if (!groups.has(groupKey)) {
            groups.set(groupKey, { name, gift_comb: giftComb, options: new Map() });
        }

        const group = groups.get(groupKey);
        if (!group.options.has(colorKey)) {
            group.options.set(colorKey, {
                label: color || "Included",
                color,
                alias: gift.alias || "",
                status,
            });
        }
    });

    return Array.from(groups.values()).map((group, groupIndex) => ({
        id: `gift-${promotionId}-${groupIndex}`,
        name: group.name,
        gift_comb: group.gift_comb,
        options: Array.from(group.options.values()).map((option, optionIndex) => ({
            id: `gift-${promotionId}-${groupIndex}-${optionIndex}`,
            ...option,
        })),
    }));
};

const buildGiftNamesLabel = (giftItems) => {
    const combinations = new Map();
    giftItems.forEach((item) => {
        if (!combinations.has(item.gift_comb)) combinations.set(item.gift_comb, []);
        combinations.get(item.gift_comb).push(item.name);
    });
    return Array.from(combinations.values(), (names) => names.join(" + ")).join(" OR ");
};

const normalizePromotion = (promotion) => {
    const channelName = promotion.channel?.name || "";
    const channelPeriod = promotion.channel?.period || "";
    const gifts = Array.isArray(promotion.gifts)
        ? promotion.gifts.map((gift) => ({
            ...gift,
            name: gift.name || "Gift",
            alias: gift.alias || "",
            color: gift.color || "",
            status: Number(gift.status ?? 0),
        }))
        : [];
    const giftItems = buildGiftItems(gifts, promotion.promotion_id);
    const giftNamesLabel = buildGiftNamesLabel(giftItems);

    return {
        ...promotion,
        id: promotion.promotion_id,
        promotionId: promotion.promotion_id,
        title: promotion.title || "Eligible Promotion",
        campaignTitle: promotion.title || "Eligible Promotion",
        subtitle: promotion.description || "",
        description: promotion.description || "",
        channelName,
        promotionPeriodLabel: channelName ? `${channelName} Period:` : "Promotion Period:",
        promotionPeriod: channelPeriod || promotion.date || "",
        gift: giftNamesLabel || promotion.description || "",
        gifts,
        giftItems,
        url: promotion.banner_url || "",
        bannerUrl: promotion.banner_url || "",
        slug: promotion.slug_url || "",
        slugUrl: promotion.slug_url || "",
        termsUrl: promotion.terms_url || "/terms",
    };
};

export const verifyPromotionEligibility = async ({
    imei,
    purchaseDate,
    recaptchaToken,
    recaptchaAction,
}) => {
    const response = await fetchHomePromos(VERIFY_ELIGIBILITY_ENDPOINT, {
        method: "POST",
        baseUrl: "",
        body: {
            imei: imei.replace(/\s+/g, ""),
            purchase_date: purchaseDate,
            ...(recaptchaToken ? { recaptcha_token: recaptchaToken } : {}),
            ...(recaptchaAction ? { recaptcha_action: recaptchaAction } : {}),
        },
    });

    if (!response?.success) {
        throw new Error(response?.message || "Unable to verify promotion eligibility.");
    }

    const promotions = Array.isArray(response.data?.promotions)
        ? response.data.promotions.map(normalizePromotion)
        : [];
    const eligible = Boolean(response.data?.eligible && promotions.length > 0);

    return {
        eligible,
        promotion: eligible ? promotions[0] : null,
        promotions,
        reason: response.data?.reason || null,
        message: response.data?.message || null,
        requestId: response.requestId || null,
    };
};
