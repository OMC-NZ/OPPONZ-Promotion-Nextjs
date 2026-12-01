import Image from "next/image";
import { FiStar } from "react-icons/fi";
import style from "./style.module.css";

export default function HolidayNotice() {
    return (
        <article className={style.notice} aria-labelledby="holiday-notice-title">
            <Image className={style.noticeLogo} src="/svg/oppo.svg" alt="OPPO" width={102} height={27} />
            <p className={style.noticeEyebrow}>HOLIDAY NOTICE</p>
            <h2 className={style.noticeTitle} id="holiday-notice-title">
                <span>Christmas &amp; New Year</span>
                <span>Service Update</span>
            </h2>
            <p className={style.noticeIntro}>
                From <time dateTime="2026-12-21">21st Dec 2026</time> to{" "}
                <time dateTime="2027-01-04">4th Jan 2027</time> (inclusive), 
                From 21 December 2026 to 4 January 2027 (inclusive), deliveries may take longer than usual, with customer support available via email only (excluding public holidays).
            </p>

            <p className={style.noticeIntro}>We appreciate your patience and understanding.</p>

            <p className={style.noticeContact}>
                For enquiries, please email
                <a href="mailto:service@oppomobile.nz">service@oppomobile.nz</a>
            </p>
            <div className={style.noticeDivider} aria-hidden="true"><FiStar /></div>
            <p className={style.noticeWishes}>
                Wishing you a Merry Christmas<br />
                and a Happy New Year.
            </p>
        </article>
    );
}
