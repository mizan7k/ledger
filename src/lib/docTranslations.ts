export type DocLanguage = 'en' | 'bn';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] || d);
}

export function formatDocAmount(amount: number, lang: DocLanguage): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return lang === 'bn' ? `৳${toBanglaDigits(formatted)}` : `৳${formatted}`;
}

export function formatDocMonth(ym: string, lang: DocLanguage): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  if (lang === 'bn') {
    return `${BN_MONTHS[(m || 1) - 1] || ''} ${toBanglaDigits(y)}`;
  }
  const date = new Date(y, (m || 1) - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatDocDate(iso: string, lang: DocLanguage): string {
  if (!iso) return '—';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  const [y, m, d] = parts;
  if (lang === 'bn') {
    return `${toBanglaDigits(d)} ${BN_MONTHS[(m || 1) - 1] || ''} ${toBanglaDigits(y)}`;
  }
  const date = new Date(y, (m || 1) - 1, d);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDocNum(val: string | number, lang: DocLanguage): string {
  return lang === 'bn' ? toBanglaDigits(val) : String(val);
}

export function translateMethod(method: string, lang: DocLanguage): string {
  if (lang === 'en') return method.toUpperCase();
  const map: Record<string, string> = {
    cash: 'নগদ (ক্যাশ)',
    bank: 'ব্যাংক ট্রান্সফার',
    bkash: 'বিকাশ',
    nagad: 'নগদ মোবাইল',
    cheque: 'চেক',
  };
  return map[method.toLowerCase()] || method;
}

export function translateCategory(category: string, lang: DocLanguage): string {
  if (lang === 'en') return category;
  const map: Record<string, string> = {
    Electricity: 'বিদ্যুৎ বিল',
    Gas: 'গ্যাস বিল',
    Maintenance: 'মেরামত ও রক্ষণাবেক্ষণ',
    'Property Tax': 'হোল্ডিং / সম্পত্তি কর',
    Water: 'পানি বিল',
    Security: 'নিরাপত্তা / দারোয়ান',
    Other: 'অন্যান্য খরচ',
  };
  return map[category] || category;
}

export const DEFAULT_CLAUSES_EN: string[] = [
  'Monthly rent must be paid in full on or before the 10th day of every calendar month.',
  'Either party wishing to terminate this tenancy must serve prior written notice according to the agreed notice period.',
  'The tenant shall keep the premises clean, in good repair, and shall not cause nuisance or unlawful activity.',
  'Subletting, transferring, or altering the structure of the premises without written consent of the landlord is strictly prohibited.',
  'Applicable electricity, gas, and prepaid meter utility charges shall be settled promptly by the tenant.',
  'Any advance security deposit paid is refundable upon handing over the premises in good condition after adjusting unpaid dues.',
];

export const DEFAULT_CLAUSES_BN: string[] = [
  'প্রতি ইংরেজি মাসের ১০ তারিখের মধ্যে অথবা তার পূর্বে সম্পূর্ণ মাসিক ভাড়া পরিশোধ করিতে হইবে।',
  'উভয় পক্ষের কেহ চুক্তি বাতিল করিতে চাহিলে নির্ধারিত নোটিশ সময়সীমা অনুযায়ী লিখিত নোটিশ প্রদান করিতে হইবে।',
  'ভাড়াটিয়া দোকান/বাসা পরিষ্কার-পরিচ্ছন্ন ও ভালো অবস্থায় রাখিবেন এবং কোনো বেআইনি বা আপত্তিকর কার্যকলাপ করিবেন না।',
  'মালিকের লিখিত অনুমতি ব্যতীত অন্য কাহাকেও সাবলেট দেওয়া, হস্তান্তর করা বা কাঠামোগত পরিবর্তন করা সম্পূর্ণ নিষিদ্ধ।',
  'প্রযোজ্য বিদ্যুৎ, গ্যাস ও প্রিপেইড মিটারের বিল ভাড়াটিয়া যথাসময়ে পরিশোধ করিবেন।',
  'বকেয়া ভাড়া ও বিল সমন্বয় সাপেক্ষে ভালো অবস্থায় বাসা/দোকান হস্তান্তর করিলে জামানতের টাকা ফেরতযোগ্য হইবে।',
];

export const DOC_LABELS = {
  en: {
    rentReceipt: 'Official Rent Receipt',
    receiptNo: 'Receipt No',
    date: 'Date',
    period: 'Billing Period',
    receivedFrom: 'Received From',
    premises: 'Premises',
    method: 'Method',
    description: 'Description',
    amount: 'Amount',
    baseRent: 'Base Rent',
    utilityCharge: 'Electricity / Utility Charge',
    extraCharge: 'Additional / Adjustment Charges',
    totalReceived: 'Total Received',
    note: 'Note',
    tenantSig: 'Tenant Signature',
    authorizedSig: 'Authorized Signature',
    ownerStatement: 'Owner Payout Statement',
    refNo: 'Ref No',
    owner: 'Owner',
    totalOwnerRent: 'Total Owner Rent',
    deductedExpenses: 'Deducted Expenses',
    netPayable: 'Net Payable to Owner',
    rentDetails: 'Rent Disbursement Details',
    expenseDetails: 'Deducted Property Expenses',
    unit: 'Unit / Shop',
    tenant: 'Tenant',
    category: 'Category',
    waivedDiscount: 'Waived (Special Consideration)',
    waiveReason: 'Waiver Reason',
    tenantPaidCol: 'Tenant Paid',
    ownerRentCol: 'Owner Rent',
    markupCol: 'Markup',
    totalMarkup: 'Total Manager Markup',
    totalCollectedWithMarkup: 'Total Collected (With Markup)',
    withoutMarkupNotice: 'Showing agreed base rent (without markup).',
    withMarkupNotice: 'Internal view: includes tenant collected totals and manager markup.',
    balanceSummary: 'Balance Summary',
    monthlyTotal: 'Monthly Total',
    previouslyPaid: 'Previously Paid',
    paidThisReceipt: 'Paid This Receipt',
    remainingDue: 'Remaining Due',
    settledLabel: 'Settled in Full',
    ownerDueSection: 'Pending & Due Payments (Owner Share)',
    ownerDueNotice: 'Uncollected rent at owner-agreed rates from Dec 2026 through this statement month. Excluded from Net Payable above.',
    ownerPaidCol: 'Paid',
    ownerDueCol: 'Owner Due',
    totalOwnerDue: 'Total Owner Due',
    allOwnerDuesSettled: 'All owner-share dues are settled across recorded months.',
    noPayments: 'No payments recorded for this owner period yet.',
    noExpenses: 'No expenses deducted on this statement.',
    leaseTitle: 'Tenancy Lease & Deed Agreement',
    agreementNo: 'Agreement No',
    statusActive: 'Active / Current',
    statusArchived: 'Archived Record',
    legalExecution: 'Stamp & Notary Details',
    stampNo: 'Stamp No',
    notaryDate: 'Notary Date',
    notaryRef: 'Notary / Court Ref',
    partiesTitle: '1. Parties to This Agreement',
    landlord: 'Landlord / Owner (First Party)',
    secondParty: 'Tenant (Second Party)',
    fatherName: "Father's Name",
    nid: 'NID / Passport',
    address: 'Address',
    phone: 'Phone',
    business: 'Business / Purpose',
    termsTitle: '2. Financial & Lease Terms',
    monthlyRent: 'Monthly Base Rent',
    utilityFee: 'Fixed Utility Charge',
    totalMonthly: 'Total Monthly Payable',
    noticePeriod: 'Leave Notice Period',
    months: 'month(s)',
    startDate: 'Deed Start Date',
    expiryDate: 'Deed Expiry Date',
    proposedRent: 'Proposed Renewal Rent',
    advanceDeposit: 'Security Advance Deposit',
    advancePaid: 'Advance Paid',
    advanceDue: 'Balance Due',
    clausesTitle: '3. Terms, Conditions & Clauses',
    signaturesTitle: 'Signatures',
    landlordSig: 'Landlord / Authorized Rep',
    witness1: 'Witness 1',
    witness2: 'Witness 2',
    monthlyReport: 'Monthly Financial Report',
    grossExpected: 'Gross Expected',
    collected: 'Collected',
    totalExpenses: 'Total Expenses',
    occupancy: 'Occupancy Rate',
    netActual: 'Net Income',
    winterProjected: 'Winter Net Projection',
    summerProjected: 'Summer Net Projection',
    lostRevenue: 'Vacant Lost Revenue',
    propertyBreakdown: 'Property Breakdown',
    property: 'Property',
    units: 'Units',
    expected: 'Expected',
    net: 'Net',
  },
  bn: {
    rentReceipt: 'অফিসিয়াল ভাড়া রশিদ',
    receiptNo: 'রশিদ নং',
    date: 'তারিখ',
    period: 'ভাড়ার মাস',
    receivedFrom: 'ভাড়া প্রদানকারীর নাম',
    premises: 'বাসা / দোকানের বিবরণ',
    method: 'পরিশোধের মাধ্যম',
    description: 'বিবরণ',
    amount: 'টাকার পরিমাণ',
    baseRent: 'মূল ভাড়া',
    utilityCharge: 'বিদ্যুৎ / ইউটিলিটি চার্জ',
    extraCharge: 'অতিরিক্ত / সমন্বয় চার্জ',
    totalReceived: 'মোট প্রাপ্ত টাকা',
    note: 'মন্তব্য',
    tenantSig: 'ভাড়াটিয়ার স্বাক্ষর',
    authorizedSig: 'কর্তৃপক্ষের স্বাক্ষর',
    ownerStatement: 'মালিকের ভাড়া ও খরচ বিবরণী',
    refNo: 'রেফারেন্স নং',
    owner: 'মালিকের নাম',
    totalOwnerRent: 'মোট মালিকের ভাড়া',
    deductedExpenses: 'কর্তনকৃত খরচ',
    netPayable: 'মালিকের নিট প্রাপ্য',
    rentDetails: 'ভাড়া আদায়ের বিবরণ',
    expenseDetails: 'কর্তনকৃত সম্পত্তির খরচ',
    unit: 'ইউনিট / দোকান',
    tenant: 'ভাড়াটিয়া',
    category: 'খাত',
    waivedDiscount: 'মওকুফকৃত টাকা (বিশেষ বিবেচনা)',
    waiveReason: 'মওকুফের কারণ',
    tenantPaidCol: 'ভাড়াটিয়ার জমা',
    ownerRentCol: 'মালিকের ভাড়া',
    markupCol: 'মার্কআপ',
    totalMarkup: 'মোট ম্যানেজার মার্কআপ',
    totalCollectedWithMarkup: 'মোট আদায় (মার্কআপ সহ)',
    withoutMarkupNotice: 'মার্কআপ ছাড়া নির্ধারিত মূল ভাড়া দেখানো হয়েছে।',
    withMarkupNotice: 'অভ্যন্তরীণ ভিউ: ভাড়াটিয়ার মোট জমা ও মার্কআপসহ হিসাব।',
    balanceSummary: 'বকেয়া ও জমার সারসংক্ষেপ',
    monthlyTotal: 'মাসিক মোট ভাড়া',
    previouslyPaid: 'পূর্বে পরিশোধিত',
    paidThisReceipt: 'এই রশিদে প্রাপ্ত',
    remainingDue: 'বাকি বকেয়া',
    settledLabel: 'সম্পূর্ণ পরিশোধিত',
    ownerDueSection: 'বকেয়া ভাড়ার বিবরণী (মালিকের নির্ধারিত হারে)',
    ownerDueNotice: 'ডিসেম্বর ২০২৬ থেকে নির্বাচিত মাস পর্যন্ত মালিকের নির্ধারিত হারে অনাদায়ী ভাড়া (উপরের নিট প্রাপ্যের বাইরে)।',
    ownerPaidCol: 'আদায়',
    ownerDueCol: 'বকেয়া',
    totalOwnerDue: 'মোট মালিকের বকেয়া',
    allOwnerDuesSettled: 'সকল মাসের মালিকের ভাড়া সম্পূর্ণ আদায় হয়েছে।',
    noPayments: 'এই সময়ের জন্য কোনো ভাড়া এন্ট্রি পাওয়া যায়নি।',
    noExpenses: 'এই বিবরণীতে কোনো খরচ কর্তন করা হয়নি।',
    leaseTitle: 'ভাড়াটিয়া চুক্তিনামা ও দলিল',
    agreementNo: 'চুক্তি নং',
    statusActive: 'চলমান চুক্তি',
    statusArchived: 'সংরক্ষিত পুরাতন চুক্তি',
    legalExecution: 'স্ট্যাম্প ও নোটারি তথ্য',
    stampNo: 'স্ট্যাম্প নং',
    notaryDate: 'নোটারির তারিখ',
    notaryRef: 'নোটারি / কোর্ট রেফারেন্স',
    partiesTitle: '১. চুক্তির পক্ষসমূহ',
    landlord: 'মালিক (প্রথম পক্ষ)',
    secondParty: 'ভাড়াটিয়া (দ্বিতীয় পক্ষ)',
    fatherName: 'পিতার নাম',
    nid: 'জাতীয় পরিচয়পত্র (NID)',
    address: 'স্থায়ী ঠিকানা',
    phone: 'মোবাইল',
    business: 'ব্যবসা / উদ্দেশ্য',
    termsTitle: '২. আর্থিক ও চুক্তির শর্তাবলি',
    monthlyRent: 'মাসিক মূল ভাড়া',
    utilityFee: 'নির্ধারিত ইউটিলিটি চার্জ',
    totalMonthly: 'মোট মাসিক প্রদেয়',
    noticePeriod: 'বাসা/দোকান ছাড়ার নোটিশ',
    months: 'মাস',
    startDate: 'চুক্তি শুরুর তারিখ',
    expiryDate: 'চুক্তি মেয়াদোত্তীর্ণের তারিখ',
    proposedRent: 'নবায়নকালীন প্রস্তাবিত ভাড়া',
    advanceDeposit: 'অগ্রিম জামানত',
    advancePaid: 'জমাকৃত অগ্রিম',
    advanceDue: 'বকেয়া অগ্রিম',
    clausesTitle: '৩. শর্তাবলি ও বিশেষ অঙ্গীকারনামা',
    signaturesTitle: 'স্বাক্ষরসমূহ',
    landlordSig: 'মালিক / প্রতিনিধি',
    witness1: 'সাক্ষী ১',
    witness2: 'সাক্ষী ২',
    monthlyReport: 'মাসিক আর্থিক প্রতিবেদন',
    grossExpected: 'মোট প্রত্যাশিত আয়',
    collected: 'মোট আদায়',
    totalExpenses: 'মোট খরচ',
    occupancy: 'ভাড়া হওয়ার হার',
    netActual: 'নিট আয়',
    winterProjected: 'শীতকালীন সম্ভাব্য নিট',
    summerProjected: 'গ্রীষ্মকালীন সম্ভাব্য নিট',
    lostRevenue: 'খালি ইউনিটের ক্ষতি',
    propertyBreakdown: 'প্রপার্টি অনুযায়ী হিসাব',
    property: 'প্রপার্টি',
    units: 'ইউনিট',
    expected: 'প্রত্যাশিত',
    net: 'নিট',
  },
} as const;
