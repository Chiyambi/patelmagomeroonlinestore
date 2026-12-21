import React, { useEffect, useState } from 'react';
import { CartItem, Product, StoreSettings } from '../types';
import { placeOrder, PlacedOrder, uploadPaymentProofFile } from '../lib/supabase';
import { friendlyError } from '../lib/friendlyError';
import { validateUploadFile } from '../lib/uploadValidation';
import { MALAWI_DISTRICTS } from '../lib/districts';
import { getRememberedReferralCode, lookupReferralCode, normalizeReferralCode, useMember } from '../lib/members';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBackToCart?: () => void;
  singleProduct?: Product | null;
  cartItems?: CartItem[];
  cartTotalMWK?: number;
  /** Called after the database has created the order. */
  onOrderSuccess: (order: PlacedOrder) => void;
  defaultMethod?: string;
  settings: StoreSettings;
}

const paymentLogoMap = {
  airtel: '/airtel.jpg',
  mpamba: '/tnm.jpg',
};


export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  onBackToCart,
  singleProduct,
  cartItems = [],
  cartTotalMWK = 0,
  onOrderSuccess,
  defaultMethod = 'airtel',
  settings,
}) => {
  const enabledMethods = settings.paymentMethods.filter((method) => method.enabled);
  const [paymentMethod, setPaymentMethod] = useState<string>(defaultMethod);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3>(1);
  const [salePrice, setSalePrice] = useState<number>(singleProduct ? singleProduct.price : cartTotalMWK);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [orderRef, setOrderRef] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [confirmedTotal, setConfirmedTotal] = useState<string>('');
  const [soldOutError, setSoldOutError] = useState('');

  // Customer Contact Details
  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [district, setDistrict] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [referrerName, setReferrerName] = useState<string | null>(null);
  const { member } = useMember();

  const originalTotal = singleProduct ? singleProduct.price : cartTotalMWK;
  const totalAmount = salePrice;
  const productName = singleProduct
    ? singleProduct.name
    : cartItems.map((item) => item.product.name).filter(Boolean).join(', ') || 'Product purchase';
  const productId = singleProduct?.id;
  const selectedPaymentMethod = enabledMethods.find((method) => method.id === paymentMethod);
  const paymentDetails = selectedPaymentMethod ? {
    label: selectedPaymentMethod.label,
    accountLabel: selectedPaymentMethod.accountLabel || (selectedPaymentMethod.id === 'bank' ? 'Account Number' : 'Code'),
    accountNumber: selectedPaymentMethod.accountNumber || 'Not configured',
    accountName: selectedPaymentMethod.accountName || 'Not configured',
    bankName: selectedPaymentMethod.instructions || (selectedPaymentMethod.id === 'bank' ? 'National Bank' : undefined),
  } : null;

  useEffect(() => {
    if (!paymentMethod && enabledMethods[0]) setPaymentMethod(enabledMethods[0].id);
    setSalePrice(singleProduct ? singleProduct.price : cartTotalMWK);
    // Reset state when modal opens
    setCheckoutStep(1);
    setOrderRef('');
    setConfirmedTotal('');
    setPaymentReference('');
    setReceiptFile(null);
    setUploadError('');
    setSoldOutError('');
    if (isOpen) {
      // A member's own orders are credited to whoever referred them by the database,
      // so only pre-fill a code that came from a shared link.
      setReferralCode((current) => current || getRememberedReferralCode());
      if (member) {
        setCustomerName((current) => current || member.fullName);
        // +265 991 234 567 -> 0991234567 (checkout expects a local number)
        const digits = (member.phone || '').replace(/\D/g, '');
        const local = digits.startsWith('265') && digits.length === 12 ? `0${digits.slice(3)}` : digits;
        setPhoneNumber((current) => current || local.slice(0, 10));
        setDistrict((current) => current || (member.district && MALAWI_DISTRICTS.includes(member.district) ? member.district : ''));
      }
    }
  }, [singleProduct, cartTotalMWK, isOpen]);

  useEffect(() => {
    let active = true;
    setReferrerName(null);
    const code = normalizeReferralCode(referralCode);
    if (code.length < 6 || code === member?.referralCode) return;
    const timer = window.setTimeout(async () => {
      const name = await lookupReferralCode(code);
      if (active) setReferrerName(name);
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [referralCode, member?.referralCode]);

  if (!isOpen) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = phoneNumber.replace(/\D/g, '');
    if (!customerName.trim() || normalizedPhone.length < 7 || normalizedPhone.length > 10 || !district) {
      setUploadError('Enter your name, choose a district, and provide a phone number of 7–10 digits.');
      return;
    }
    if (!salePrice || !receiptFile) {
      setUploadError('Please upload proof of payment before continuing.');
      return;
    }

    const validation = validateUploadFile(receiptFile, {
      maxSizeBytes: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });

    if (!validation.valid) {
      setUploadError(validation.error ?? 'Please choose a supported receipt file.');
      return;
    }

    const reference = paymentReference.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9./_-]{3,39}$/.test(reference)) {
      setUploadError('Enter the transaction ID from your payment confirmation SMS or bank slip.');
      return;
    }

    setUploadError('');
    setSoldOutError('');
    setIsProcessing(true);

    try {
      const proofPath = await uploadPaymentProofFile(receiptFile);
      // The database works out prices and the total, checks stock, and refuses
      // a transaction ID or proof that was already used.
      const order = await placeOrder({
        items: singleProduct
          ? [{ product_id: singleProduct.id, quantity: 1 }]
          : cartItems.map((item) => ({ product_id: item.product.id, quantity: item.quantity })),
        customerName: customerName.trim(),
        phone: normalizedPhone,
        district: district.trim(),
        paymentMethod,
        paymentReference: reference,
        proofPath,
        referralCode: normalizeReferralCode(referralCode) || undefined,
      });
      setOrderRef(order.id);
      setConfirmedTotal(order.formattedTotal);
      setCheckoutStep(3);
      onOrderSuccess(order);
    } catch (error) {
      const message = friendlyError(error);
      if (/stock|available/i.test(message)) setSoldOutError(message);
      else setUploadError(message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-3xl max-w-lg w-full p-6 md:p-8 shadow-2xl relative my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 inline-flex items-center gap-2 rounded-full border border-outline-variant/70 bg-surface-container-low px-3 py-2 text-sm font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
        >
          <span className="material-symbols-outlined text-[18px]">close</span>
          <span>Close</span>
        </button>

        {checkoutStep === 3 ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-16 h-16 bg-secondary-container text-secondary rounded-full flex items-center justify-center mx-auto text-3xl shadow-sm">
              <span className="material-symbols-outlined text-4xl">check_circle</span>
            </div>
            <h3 className="text-headline-md font-bold text-on-surface">Payment Proof Submitted</h3>
            <p className="text-sm text-on-surface-variant max-w-sm mx-auto">
              Your proof of payment for <strong className="text-primary font-bold">{confirmedTotal || `MWK ${totalAmount.toLocaleString()}`}</strong> is now pending admin verification. A receipt will be available once payment is confirmed.
            </p>
            <div className="bg-surface-container p-4 rounded-2xl border border-outline-variant/40 text-left text-xs space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-on-surface-variant">Order Reference:</span>
                <span className="font-bold text-primary">{orderRef}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-on-surface-variant">Payment Method:</span>
                <span className="font-bold text-on-surface uppercase">{paymentMethod}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-on-surface-variant">Proof Upload:</span>
                <span className="font-bold text-on-surface">{receiptFile?.name || 'Uploaded'}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-3">
              <button
                onClick={() => setCheckoutStep(2)}
                className="w-full bg-surface-container-low text-on-surface py-3 rounded-xl font-bold text-sm hover:bg-surface-container-high transition-all flex items-center justify-center gap-1 border border-outline-variant"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                <span>Back</span>
              </button>
              <button
                onClick={onClose}
                className="w-full bg-primary text-on-primary py-3 rounded-xl font-bold text-sm hover:brightness-110 transition-all"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        ) : isProcessing ? (
          <div className="text-center py-12 space-y-4">
            <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
            <h3 className="text-body-lg font-bold text-on-surface">Processing your order…</h3>
            <p className="text-xs text-on-surface-variant">
              Uploading your proof and submitting the order for verification.
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3 mb-4">
              {checkoutStep === 2 && (
                <button
                  onClick={() => setCheckoutStep(1)}
                  className="p-1.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                </button>
              )}
              {checkoutStep === 1 && (
                <button
                  onClick={onBackToCart || onClose}
                  className="p-1.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                </button>
              )}
              <span className="bg-primary-container/30 text-primary text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                STEP {checkoutStep} OF 2
              </span>
            </div>
            {/* Sold out error */}
            {soldOutError && (
              <div className="mb-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 font-medium flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">inventory</span>
                <span>{soldOutError}</span>
              </div>
            )}

            <div className="mb-6">
              <span className="bg-primary-container/30 text-primary text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider block w-fit mb-1">
                SECURE CHECKOUT
              </span>
              <h3 className="text-headline-md font-bold text-on-surface">Complete Your Order</h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Instant delivery processing across Malawi.
              </p>
            </div>

            {/* Order summary */}
            <div className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/40 mb-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <span className="text-xs text-on-surface-variant block">Item / Order Total</span>
                  <span className="font-bold text-on-surface text-sm truncate max-w-[250px] block">{productName}</span>
                </div>
                <div className="text-right">
                  <span className="text-price-display text-primary font-bold text-lg block">
                    MWK {originalTotal.toLocaleString()}
                  </span>
                  {salePrice !== originalTotal && (
                    <span className="text-xs text-on-surface-variant">Negotiated: MWK {salePrice.toLocaleString()}</span>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handlePay} className="space-y-4">
              {checkoutStep === 1 && (
                <>
                  {/* Customer Information */}
                  <div className="space-y-3 bg-surface-container-low p-4 rounded-2xl border border-outline-variant/40">
                    <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider">Customer Details</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Your Full Name *</label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="e.g. Madalitso Banda"
                          className="w-full px-3 py-2 rounded-xl border border-outline-variant text-xs text-on-surface bg-white focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Phone Number (Airtel / TNM) *</label>
                        <input
                          type="tel"
                          required
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="Up to 10 digits"
                          inputMode="numeric"
                          maxLength={10}
                          pattern="[0-9]{7,10}"
                          className="w-full px-3 py-2 rounded-xl border border-outline-variant text-xs text-on-surface bg-white focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-on-surface-variant mb-1">Delivery District / City *</label>
                      <select
                        required
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-outline-variant text-xs text-on-surface bg-white focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        <option value="">Select district</option>
                        {MALAWI_DISTRICTS.map((districtName) => <option key={districtName} value={districtName}>{districtName}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-on-surface-variant mb-1" htmlFor="checkout-referral">Referral code (optional)</label>
                      <input
                        id="checkout-referral"
                        type="text"
                        value={referralCode}
                        maxLength={12}
                        onChange={(e) => setReferralCode(normalizeReferralCode(e.target.value))}
                        placeholder="Code from the person who told you about us"
                        className="w-full px-3 py-2 rounded-xl border border-outline-variant text-xs text-on-surface bg-white uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      {referrerName && <p className="mt-1 text-[11px] font-bold text-primary">Referred by {referrerName}</p>}
                      {member && normalizeReferralCode(referralCode) === member.referralCode && (
                        <p className="mt-1 text-[11px] text-on-surface-variant">This is your own code, so it won't count as a referral.</p>
                      )}
                    </div>
                  </div>

                  {/* Payment method */}
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-2">Select Payment Method</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {enabledMethods.map((method) => {
                        const isSelected = paymentMethod === method.id;
                        const selectedClasses = method.id === 'airtel'
                          ? 'border-red-500 bg-red-50 text-red-700 ring-2 ring-red-300 shadow-sm'
                          : method.id === 'mpamba'
                            ? 'border-green-600 bg-green-50 text-green-700 ring-2 ring-green-300 shadow-sm'
                            : 'border-primary bg-primary-container/20 text-primary ring-2 ring-primary/40 shadow-sm';

                        return (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => setPaymentMethod(method.id)}
                            className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all font-medium ${
                              isSelected
                                ? `${selectedClasses}`
                                : 'border-outline-variant bg-white text-on-surface hover:bg-surface-container'
                            }`}
                          >
                            {method.logoUrl && <img src={method.logoUrl} alt={method.label} className="h-5 object-contain" />}
                            {!method.logoUrl && <span className="material-symbols-outlined text-[20px]">account_balance</span>}
                            <span className="text-[11px]">
                              {method.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  
                  <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={onBackToCart || onClose}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-outline-variant bg-surface-container-low text-on-surface py-3.5 rounded-xl font-label-bold text-base hover:bg-surface-container transition-all"
                    >
                      <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!customerName.trim() || !phoneNumber.trim()) {
                          setUploadError('Please enter your full name and phone number to continue.');
                          return;
                        }
                        setUploadError('');
                        setCheckoutStep(2);
                      }}
                      className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-label-bold text-base hover:brightness-110 active:scale-95 transition-all shadow-md"
                    >
                      Continue to Payment
                    </button>
                  </div>
                </>
              )}

              {checkoutStep === 2 && (
                <>
                  {/* Payment details (read-only) */}
              <div className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-4 space-y-3">
                {selectedPaymentMethod && paymentDetails && (
                  <div className="space-y-2">
                    <div className={`flex items-center gap-2 ${selectedPaymentMethod.id === 'airtel' ? 'text-red-600' : selectedPaymentMethod.id === 'mpamba' ? 'text-green-700' : 'text-primary'}`}>
                      <span className="material-symbols-outlined text-[18px]">
                        {selectedPaymentMethod.id === 'airtel' ? 'wallet' : selectedPaymentMethod.id === 'mpamba' ? 'mobile_friendly' : 'account_balance'}
                      </span>
                      <span className="text-sm font-bold">{paymentDetails.label} — Send to:</span>
                    </div>
                    <div className={`rounded-xl border p-3 text-sm space-y-1.5 shadow-sm select-all ${selectedPaymentMethod.id === 'airtel' ? 'bg-white border-red-100' : selectedPaymentMethod.id === 'mpamba' ? 'bg-white border-green-100' : 'bg-white border-primary/20'}`}>
                      <div className="flex justify-between gap-3">
                        <span className="text-on-surface-variant">{paymentDetails.accountLabel}:</span>
                        <span className="font-bold text-on-surface">{paymentDetails.accountNumber}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-on-surface-variant">Name:</span>
                        <span className="font-bold text-on-surface">{paymentDetails.accountName}</span>
                      </div>
                      {paymentDetails.bankName && (
                        <div className="flex justify-between gap-3">
                          <span className="text-on-surface-variant">Bank:</span>
                          <span className="font-bold text-on-surface">{paymentDetails.bankName}</span>
                        </div>
                      )}
                      <div className="flex justify-between gap-3">
                        <span className="text-on-surface-variant">Amount:</span>
                        <span className="font-bold text-primary">MWK {totalAmount.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Transaction ID (stops one payment being used for two orders) */}
              <div className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-4">
                <label htmlFor="payment-reference" className="block text-xs font-bold text-on-surface mb-2">
                  Transaction ID
                </label>
                <input
                  id="payment-reference"
                  required
                  value={paymentReference}
                  onChange={(e) => { setPaymentReference(e.target.value.slice(0, 40)); setUploadError(''); }}
                  placeholder="e.g. CI231221.1530.A12345"
                  autoComplete="off"
                  className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-2.5 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">Copy it from the confirmation SMS (Airtel Money / Mpamba) or from your bank slip.</p>
              </div>

              {/* Upload payment proof */}
              <div className="rounded-2xl border border-outline-variant/50 bg-surface-container-low p-4">
                <label className="block text-xs font-bold text-on-surface mb-2">
                  Upload Payment Proof (screenshot or PDF)
                </label>
                <div
                  className="border-2 border-dashed border-outline-variant rounded-xl p-4 text-center cursor-pointer hover:border-primary hover:bg-primary-container/5 transition-colors"
                  onClick={() => document.getElementById('proof-file-input')?.click()}
                >
                  <input
                    id="proof-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => {
                      const selectedFile = e.target.files?.[0] ?? null;
                      setReceiptFile(selectedFile);
                      setUploadError('');
                    }}
                    className="hidden"
                  />
                  <span className="material-symbols-outlined text-3xl text-outline-variant mb-2 block">upload_file</span>
                  {receiptFile ? (
                    <p className="text-sm font-bold text-primary">✅ {receiptFile.name}</p>
                  ) : (
                    <p className="text-xs text-on-surface-variant">Click to choose a JPG, PNG, WEBP, or PDF receipt</p>
                  )}
                  <p className="text-[11px] text-on-surface-variant mt-2">Maximum size: 5MB</p>
                </div>
                {uploadError && <p className="text-[11px] text-rose-600 mt-2">{uploadError}</p>}
              </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setCheckoutStep(1)}
                      className="w-full bg-surface-container-low text-on-surface py-3.5 rounded-xl font-label-bold text-base hover:bg-surface-container transition-all border border-outline-variant"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={!receiptFile || !paymentReference.trim() || !!soldOutError || isProcessing}
                      className="w-full bg-primary text-on-primary py-3.5 rounded-xl font-label-bold text-base hover:brightness-110 active:scale-95 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Complete Order
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
