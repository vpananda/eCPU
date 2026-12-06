import os
import re
import logging
import httpx
from pathlib import Path
from typing import List, Optional, Dict, Any
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(ENV_PATH)

logger = logging.getLogger("whatsapp_service")

API_VERSION = "v21.0"

def get_config():
    return {
        "phone_id": os.getenv("META_WHATSAPP_PHONE_ID", "1401641583041163"),
        "account_id": os.getenv("META_WHATSAPP_ACCOUNT_ID", "3654992631346126"),
        "token": os.getenv("META_WHATSAPP_TOKEN", "").strip(),
    }

def clean_phone_number(phone: str) -> str:
    """Format phone number with country code (e.g. 919876543210 for India)"""
    if not phone:
        return ""
    digits = re.sub(r"\D", "", phone)
    if not digits:
        return ""
    # 10-digit number -> default to India 91 prefix
    if len(digits) == 10:
        return f"91{digits}"
    # 11-digit starting with 0
    if len(digits) == 11 and digits.startswith("0"):
        return f"91{digits[1:]}"
    return digits

def sanitize_template_param(val: Any) -> str:
    """Sanitizes text for Meta WhatsApp template parameter: strips newlines, tabs, and trims multiple spaces to prevent Meta #132018 error."""
    s = str(val if val is not None else "").strip()
    # Replace newlines/tabs with bullet separator
    s = re.sub(r"[\r\n\t]+", " • ", s)
    # Collapse 4+ consecutive spaces
    s = re.sub(r" {4,}", "   ", s)
    # Clean up multiple bullets e.g. " • • " -> " • "
    s = re.sub(r"(?:•\s*){2,}", "• ", s)
    return s.strip(" •")

async def send_whatsapp_template(
    to_phone: str,
    template_name: str,
    parameters: Optional[List[str]] = None,
    language_code: str = "en_US"
) -> Dict[str, Any]:
    """
    Send an approved WhatsApp Utility / Marketing Template.
    If parameters is None/empty, it sends a zero-variable template (like 'hello_world').
    """
    cfg = get_config()
    token = cfg["token"]
    phone_id = cfg["phone_id"]

    if not token:
        return {
            "success": False,
            "error": "META_WHATSAPP_TOKEN is missing in backend/.env. Please paste your Meta Access Token."
        }

    clean_to = clean_phone_number(to_phone)
    if not clean_to:
        return {"success": False, "error": f"Invalid recipient phone number: '{to_phone}'"}

    components = []
    if parameters:
        components.append({
            "type": "body",
            "parameters": [{"type": "text", "text": sanitize_template_param(p)} for p in parameters]
        })

    payload: Dict[str, Any] = {
        "messaging_product": "whatsapp",
        "to": clean_to,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": language_code}
        }
    }
    if components:
        payload["template"]["components"] = components

    url = f"https://graph.facebook.com/{API_VERSION}/{phone_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            data = resp.json()

            if resp.status_code == 200 and "messages" in data:
                msg_id = data["messages"][0]["id"]
                logger.info(f"WhatsApp sent successfully to {clean_to}: msg_id={msg_id}")
                return {
                    "success": True,
                    "message_id": msg_id,
                    "recipient": clean_to,
                    "template": template_name
                }
            else:
                err_msg = data.get("error", {}).get("message", "Unknown Meta error")
                err_code = data.get("error", {}).get("code")
                err_subcode = data.get("error", {}).get("error_subcode")
                logger.error(f"Meta WhatsApp error ({err_code}/{err_subcode}): {err_msg}")
                return {
                    "success": False,
                    "error": err_msg,
                    "details": data.get("error", {})
                }
    except Exception as e:
        logger.error(f"WhatsApp request failed: {e}")
        return {"success": False, "error": str(e)}

WA_DISCLAIMERS = {
    "en": "⚠️ *Disclaimer:* For any dispute, discrepancy, or missing produce/weight, please contact your store in-charge immediately.",
    "ta": "⚠️ *Disclaimer / குறிப்பு:* For any dispute or missing produce, contact your store in-charge.\n_(ஏதேனும் முரண்பாடு அல்லது விடுபட்ட விவரங்களுக்கு உடனடியாக உங்கள் ஸ்டோர் இன்சார்ஜை தொடர்பு கொள்ளவும்)_",
    "ml": "⚠️ *Disclaimer / നിരാകരണം:* For any dispute or missing produce, contact your store in-charge.\n_(എന്തെങ്കിലും തർക്കമോ കുറവോ ഉണ്ടെങ്കിൽ ഉടൻ തന്നെ നിങ്ങളുടെ സ്റ്റോർ ഇൻ-ചാർജുമായി ബന്ധപ്പെടുക)_",
    "kn": "⚠️ *Disclaimer / ಹಕ್ಕು ನಿರಾಕರಣೆ:* For any dispute or missing produce, contact your store in-charge.\n_(ಯಾವುದೇ ವಿವಾದ ಅಥವಾ ಕೊರತೆ ಇದ್ದಲ್ಲಿ ತಕ್ಷಣ ನಿಮ್ಮ ಸ್ಟೋರ್ ಇನ್‌ಚಾರ್ಜ್ ಅವರನ್ನು ಸಂಪರ್ಕಿಸಿ)_",
    "te": "⚠️ *Disclaimer / గమనిక:* For any dispute or missing produce, contact your store in-charge.\n_(ఏదైనా వివాదం లేదా సరుకు/బరువు తేడా ఉంటే, దయచేసి వెంటనే మీ స్టోర్ ఇన్-ఛార్జ్ ను సంప్రదించండి)_",
    "hi": "⚠️ *Disclaimer / अस्वीकरण:* For any dispute or missing produce, contact your store in-charge.\n_(किसी भी विवाद, विसंगति या कमी के लिए कृपया तुरंत अपने स्टोर इन-चार्ज से संपर्क करें)_",
}

def get_whatsapp_disclaimer(lang: str = "en") -> str:
    disclaimers = {
        "en": "> _Disclaimer: For any dispute or missing produce, contact your store in-charge._",
        "ta": "> _குறிப்பு: ஏதேனும் முரண்பாடு அல்லது விடுபட்ட விவரங்களுக்கு உங்கள் ஸ்டோர் இன்சார்ஜை தொடர்பு கொள்ளவும்._",
        "ml": "> _നിരാകരണം: എന്തെങ്കിലും തർക്കമോ കുറവോ ഉണ്ടെങ്കിൽ ഉടൻ തന്നെ നിങ്ങളുടെ സ്റ്റോർ ഇൻ-ചാർജുമായി ബന്ധപ്പെടുക._",
        "kn": "> _ಹಕ್ಕು ನಿರಾಕರಣೆ: ಯಾವುದೇ ವಿವಾದ ಅಥವಾ ಕೊರತೆ ಇದ್ದಲ್ಲಿ ತಕ್ಷಣ ನಿಮ್ಮ ಸ್ಟೋರ್ ಇನ್‌ಚಾರ್ಜ್ ಅವರನ್ನು ಸಂಪರ್ಕಿಸಿ._",
        "te": "> _గమనిక: ఏదైనా వివాదం அல்லது సరుకు తేడా ఉంటే, దయచేసి మీ స్టోర్ ఇన్-ఛార్జ్ ను సంప్రదించండి._",
        "hi": "> _अस्वीकरण: किसी भी विवाद या कमी के लिए कृपया तुरंत अपने स्टोर इन-चार्ज से संपर्क करें।_",
    }
    return disclaimers.get((lang or "").lower(), disclaimers["ta"])


async def send_whatsapp_text(to_phone: str, message_text: str, language_code: str = "en") -> Dict[str, Any]:
    """
    Send a direct text message via WhatsApp Cloud API.
    (Note: Meta allows freeform text if recipient has messaged your business number in the past 24 hours).
    """
    cfg = get_config()
    token = cfg["token"]
    phone_id = cfg["phone_id"]

    if not token:
        return {"success": False, "error": "META_WHATSAPP_TOKEN is missing in backend/.env"}

    clean_to = clean_phone_number(to_phone)
    if not clean_to:
        return {"success": False, "error": f"Invalid recipient phone: '{to_phone}'"}

    # Automatically append store in-charge disclaimer if not already present
    body_text = message_text.strip()
    disclaimer = f"\n\n{get_whatsapp_disclaimer(language_code)}"
    if "dispute" not in body_text.lower() and "in-charge" not in body_text.lower() and "in charge" not in body_text.lower():
        body_text = f"{body_text}{disclaimer}"

    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": clean_to,
        "type": "text",
        "text": {"preview_url": False, "body": body_text}
    }

    url = f"https://graph.facebook.com/{API_VERSION}/{phone_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            data = resp.json()
            if resp.status_code == 200 and "messages" in data:
                return {"success": True, "message_id": data["messages"][0]["id"]}
            else:
                return {"success": False, "error": data.get("error", {}).get("message", "Meta API Error"), "details": data.get("error", {})}
    except Exception as e:
        return {"success": False, "error": str(e)}


from datetime import datetime, timezone, timedelta

IST = timezone(timedelta(hours=5, minutes=30))

def format_datetime_str(dt_val: Optional[str] = None) -> str:
    """Format timestamp into DD-MM-YYYY hh:mm AM/PM in IST"""
    now_ist = datetime.now(timezone.utc).astimezone(IST)
    if not dt_val:
        return now_ist.strftime("%d-%m-%Y %I:%M %p")
    try:
        s = str(dt_val).strip()
        if "-" in s and any(m in s for m in ["AM", "PM", "am", "pm"]):
            return s
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_ist = dt.astimezone(IST)
        return dt_ist.strftime("%d-%m-%Y %I:%M %p")
    except Exception:
        return now_ist.strftime("%d-%m-%Y %I:%M %p")

def format_date_str(dt_val: Optional[Any] = None) -> str:
    """Format date/timestamp into DD-MM-YYYY in IST"""
    now_ist = datetime.now(timezone.utc).astimezone(IST)
    if not dt_val:
        return now_ist.strftime("%d-%m-%Y")
    try:
        if hasattr(dt_val, "astimezone") and getattr(dt_val, "tzinfo", None) is not None:
            return dt_val.astimezone(IST).strftime("%d-%m-%Y")
        if hasattr(dt_val, "strftime") and not isinstance(dt_val, str):
            return dt_val.strftime("%d-%m-%Y")
        s = str(dt_val).strip()
        if len(s) == 10 and s[4] == "-" and s[7] == "-":
            return datetime.strptime(s, "%Y-%m-%d").strftime("%d-%m-%Y")
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).strftime("%d-%m-%Y")
    except Exception:
        return now_ist.strftime("%d-%m-%Y")

def clean_branch_label(b_name: Optional[str]) -> str:
    if not b_name:
        return "Main"
    s = str(b_name).strip()
    if s.lower().endswith(" branch"):
        s = s[:-7].strip()
    return s or "Main"

# -----------------------------------------------------------------------------
# BUSINESS DOMAIN HELPERS FOR E3 AGRO (BRANCH NAME ONLY SIGN-OFF)
# -----------------------------------------------------------------------------

async def send_arrival_receipt(
    to_phone: str,
    customer_name: str,
    product_name: str,
    branch_name: str,
    batch_no: str,
    raw_weight: float,
    bags: int,
    arrival_time: Optional[str] = None,
    language_code: str = "en"
) -> Dict[str, Any]:
    """Send Stock Arrival Receipt with Wet Product, Arrival Time, and Branch Name only in Thank You"""
    clean_prod = product_name or "Cardamom"
    formatted_time = format_datetime_str(arrival_time)
    branch_label = clean_branch_label(branch_name)
    lang = language_code or "en"

    # 1. Try v7 (With Italic Blockquote Disclaimer: > _..._, multilingual: en, ta, ml, kn, te, hi)
    res_v7 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v7",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            formatted_time,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code=lang
    )
    if res_v7.get("success"):
        return res_v7

    # 2. Try v6 (With Store In-charge Disclaimer, multilingual: en, ta, ml, kn, te, hi)
    res_v6 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v6",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            formatted_time,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code=lang
    )
    if res_v6.get("success"):
        return res_v6

    # 2. Try v5 (Thanks,\n{{7}} only - without Branch and with multi-language: en, ta, ml, kn, te, hi)
    res_v5 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v5",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            formatted_time,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code=lang
    )
    if res_v5.get("success"):
        return res_v5

    # 2. Try v4 (Thank you,\n{{7}} Branch - without E3 Agro)
    res = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v4",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            formatted_time,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code="en"
    )
    if res.get("success"):
        return res

    # 2. Fallback to approved v3 (Arrival: {{4}} + Thank you, E3 Agro - {{7}} Branch)
    logger.info(f"e3_arrival_receipt_v4 pending ({res.get('error')}), using approved e3_arrival_receipt_v3")
    res_v3 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v3",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            formatted_time,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code="en"
    )
    if res_v3.get("success"):
        return res_v3

    # 3. Fallback to approved v2
    return await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_arrival_receipt_v2",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{raw_weight:,.1f}",
            str(bags),
            branch_label
        ],
        language_code="en"
    )

async def send_drying_completed(
    to_phone: str,
    customer_name: str,
    product_name: str,
    batch_no: str,
    dry_weight: float,
    branch_name: str,
    language_code: str = "en",
    padi_weight: Optional[float] = None,
    arrival_date: Optional[Any] = None,
    raw_weight: Optional[float] = None
) -> Dict[str, Any]:
    """Send Processing Complete with Arrival Date, Wet Weight, Dry Weight, Ratio, Padi Weight and Branch Name only in Thank You"""
    clean_prod = product_name or "Cardamom"
    branch_label = clean_branch_label(branch_name)
    lang = language_code or "en"
    padi_val = float(padi_weight or 0)
    wet_val = float(raw_weight or 0)
    arrival_str = format_date_str(arrival_date)
    ratio_str = f"{(wet_val / dry_weight):.2f} : 1" if wet_val > 0 and dry_weight > 0 else "-"

    # 1. Try v8 (With Arrival Date, Wet Weight, Dry Weight, Wet:Dry Ratio, Padi Weight & Italic Blockquote Disclaimer)
    res_v8 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v8",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            arrival_str,
            f"{wet_val:,.1f}",
            f"{dry_weight:,.2f}",
            ratio_str,
            f"{padi_val:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v8.get("success"):
        return res_v8

    # 2. Fallback to v7 (with Italic Blockquote Disclaimer: > _..._, explicit Padi Weight line)
    res_v7 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v7",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{dry_weight:,.2f}",
            f"{padi_val:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v7.get("success"):
        return res_v7

    # 2. Try v6 (with Store In-charge Disclaimer and explicit Padi Weight line)
    res_v6 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v6",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{dry_weight:,.2f}",
            f"{padi_val:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v6.get("success"):
        return res_v6

    # 2. Try v5 (with explicit Padi Weight line)
    res_v5 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v5",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{dry_weight:,.2f}",
            f"{padi_val:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v5.get("success"):
        return res_v5

    # 2. Try v4 (Thanks,\n{{5}} only - approved in en, ta)
    dry_display = (
        (f"{dry_weight:,.2f} KG (படி 1L: {padi_val:,.2f})" if lang == "ta" else f"{dry_weight:,.2f} KG (Padi 1L: {padi_val:,.2f})")
        if padi_val > 0 else f"{dry_weight:,.2f} KG"
    )
    res_v4 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v4",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            dry_display,
            branch_label
        ],
        language_code=lang
    )
    if res_v4.get("success"):
        return res_v4

    # 2. Try v3 (Thank you,\n{{5}} Branch - without E3 Agro)
    res = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v3",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{dry_weight:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res.get("success"):
        return res

    # 2. Fallback to approved v2
    logger.info(f"e3_drying_completed_v3 pending ({res.get('error')}), using approved e3_drying_completed_v2")
    return await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_drying_completed_v2",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{dry_weight:,.2f}",
            branch_label
        ],
        language_code="en"
    )

async def send_delivery_statement(
    to_phone: str,
    customer_name: str,
    product_name: str,
    batch_no: str,
    delivered_weight: float,
    delivered_to: str,
    bill_amount: float,
    amount_received: float,
    batch_pending: float,
    overall_pending: float,
    branch_name: str,
    language_code: str = "en"
) -> Dict[str, Any]:
    """Send Delivery Confirmation with Receiver & Branch Name only in Thank You"""
    clean_prod = product_name or "Cardamom"
    branch_label = clean_branch_label(branch_name)
    lang = language_code or "en"

    # 1. Try v4 (Thanks,\n{{10}} only - approved in en, ta)
    res_v4 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_delivery_statement_v4",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{delivered_weight:,.2f}",
            delivered_to or "Customer",
            f"{bill_amount:,.2f}",
            f"{amount_received:,.2f}",
            f"{batch_pending:,.2f}",
            f"{overall_pending:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v4.get("success"):
        return res_v4

    # 2. Try v3 (Thank you for choosing {{10}} Branch! - without E3 Agro)
    res = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_delivery_statement_v3",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{delivered_weight:,.2f}",
            delivered_to or "Customer",
            f"{bill_amount:,.2f}",
            f"{amount_received:,.2f}",
            f"{batch_pending:,.2f}",
            f"{overall_pending:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res.get("success"):
        return res

    # 2. Fallback to approved v2
    logger.info(f"e3_delivery_statement_v3 pending ({res.get('error')}), using approved e3_delivery_statement_v2")
    return await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_delivery_statement_v2",
        parameters=[
            customer_name,
            clean_prod,
            batch_no,
            f"{delivered_weight:,.2f}",
            delivered_to or "Customer",
            f"{bill_amount:,.2f}",
            f"{amount_received:,.2f}",
            f"{batch_pending:,.2f}",
            f"{overall_pending:,.2f}",
            branch_label
        ],
        language_code="en"
    )

async def send_payment_receipt(
    to_phone: str,
    customer_name: str,
    amount: float,
    date: str,
    receipt_no: str,
    balance: float,
    branch_name: str = "Main",
    language_code: str = "en"
) -> Dict[str, Any]:
    """Send Payment Collection Confirmation with Branch Name only in Thank You"""
    branch_label = clean_branch_label(branch_name)
    lang = language_code or "en"

    # 1. Try v4 (Thanks,\n{{6}} only - approved in en, ta)
    res_v4 = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_payment_receipt_v4",
        parameters=[
            customer_name,
            f"{amount:,.2f}",
            date,
            receipt_no,
            f"{balance:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res_v4.get("success"):
        return res_v4

    # 2. Try v3 (Thank you,\n{{6}} Branch - without E3 Agro)
    res = await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_payment_receipt_v3",
        parameters=[
            customer_name,
            f"{amount:,.2f}",
            date,
            receipt_no,
            f"{balance:,.2f}",
            branch_label
        ],
        language_code=lang
    )
    if res.get("success"):
        return res

    # 2. Fallback to approved v2
    logger.info(f"e3_payment_receipt_v3 pending ({res.get('error')}), using approved e3_payment_receipt_v2")
    return await send_whatsapp_template(
        to_phone=to_phone,
        template_name="e3_payment_receipt_v2",
        parameters=[
            customer_name,
            f"{amount:,.2f}",
            date,
            receipt_no,
            f"{balance:,.2f}",
            branch_label
        ],
        language_code="en"
    )


async def send_daily_summary_whatsapp(
    to_phone: str,
    branch_name: str,
    date_display: str,
    arr_summary: str,
    dryers_summary: str,
    deliv_summary: str,
    fin_summary: str,
    full_message_text: str = "",
    branch_breakdown: str = "",
    recipient_name: str = "Director / Manager",
    completed_summary: str = "",
    billing_summary: str = "",
    collections_summary: str = "",
    cashflow_summary: str = "",
    branch_lines: Optional[List[str]] = None
) -> Dict[str, Any]:
    """
    Sends daily operational summary to a recipient.
    For All Branches (Executives/Directors): Uses clean 'e3_executive_summary_v2' (fallback: v1).
    For Individual Branches: Uses clean 'e3_daily_summary_v3' (fallback: v1).
    Falls back to direct freeform text if templates fail.
    """
    clean_to = clean_phone_number(to_phone)
    if not clean_to:
        return {"success": False, "error": f"Invalid recipient phone: '{to_phone}'"}

    # 1. Primary: Use Meta-approved Utility templates (guarantees delivery outside 24-hr window)
    try:
        if branch_name == "All Branches" and (branch_lines or branch_breakdown):
            # Try clean v2 executive report first (11 structured variables, 1 line per branch)
            if branch_lines:
                padded_lines = list(branch_lines[:3])
                while len(padded_lines) < 3:
                    padded_lines.append("-")
                tpl_v2 = await send_whatsapp_template(
                    to_phone=clean_to,
                    template_name="e3_executive_summary_v2",
                    parameters=[
                        date_display,
                        arr_summary,
                        dryers_summary,
                        completed_summary or "0.0 KG Dry",
                        deliv_summary,
                        billing_summary or "Rs. 0",
                        collections_summary or "Rs. 0",
                        cashflow_summary or "Exp: Rs. 0 | Bank: Rs. 0",
                        padded_lines[0],
                        padded_lines[1],
                        padded_lines[2],
                    ],
                    language_code="en"
                )
                if tpl_v2.get("success"):
                    return tpl_v2
                logger.info(f"e3_executive_summary_v2 fallback ({tpl_v2.get('error')}), trying v1")

            # Fallback to v1 executive template
            tpl_res = await send_whatsapp_template(
                to_phone=clean_to,
                template_name="e3_executive_summary_v1",
                parameters=[
                    date_display,
                    arr_summary,
                    dryers_summary,
                    deliv_summary,
                    fin_summary,
                    branch_breakdown or " | ".join(branch_lines or [])
                ],
                language_code="en"
            )
        else:
            # Try clean v3 branch daily report first (10 structured variables)
            tpl_v3 = await send_whatsapp_template(
                to_phone=clean_to,
                template_name="e3_daily_summary_v3",
                parameters=[
                    branch_name,
                    date_display,
                    recipient_name or "Branch Manager",
                    arr_summary,
                    dryers_summary,
                    completed_summary or "0.0 KG Dry",
                    deliv_summary,
                    billing_summary or "Rs. 0",
                    collections_summary or "Rs. 0",
                    cashflow_summary or "Exp: Rs. 0 | Bank: Rs. 0",
                ],
                language_code="en"
            )
            if tpl_v3.get("success"):
                return tpl_v3
            logger.info(f"e3_daily_summary_v3 fallback ({tpl_v3.get('error')}), trying v1")

            # Fallback to v1 branch template
            tpl_res = await send_whatsapp_template(
                to_phone=clean_to,
                template_name="e3_daily_summary_v1",
                parameters=[
                    recipient_name or "Director / Manager",
                    branch_name,
                    date_display,
                    arr_summary,
                    dryers_summary,
                    deliv_summary,
                    fin_summary
                ],
                language_code="en"
            )

        if tpl_res.get("success"):
            return tpl_res
        logger.warning(f"Daily summary template send failed ({tpl_res.get('error')}), falling back to direct text")
    except Exception as e:
        logger.warning(f"Template send exception: {e}")

    # 2. Fallback: Direct text message (works if recipient messaged business in last 24 hrs)
    if full_message_text:
        direct_res = await send_whatsapp_text(to_phone=clean_to, message_text=full_message_text)
        if direct_res.get("success"):
            return direct_res

    return {"success": False, "error": "Both template and direct text send failed"}


