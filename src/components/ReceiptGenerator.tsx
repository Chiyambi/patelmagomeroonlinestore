import React, { useEffect, useMemo, useState } from 'react';
import { Product, Order, StoreSettings } from '../types';
import { downloadReceiptPdf, numberToWords as sharedNumberToWords } from '../lib/receiptPdf';

interface ReceiptGeneratorProps {
  order?: Order | null;
  product?: Product | null;
  cartTotalMWK?: number;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

interface ReceiptRecord {
  receiptNumber: string;
  date: string;
  receivedFrom: string;
  amountKwacha: string;
  amountCents: string;
  amountWords: string;
  purpose: string;
  productName: string;
  createdAt: string;
}

const padReceiptNumber = (value: number) => value.toString().padStart(3, '0');
const isGenericOrderDescription = (value?: string) => !value || value === 'Multiple Laptop Order' || value === 'Multiple Product Order';

const ReceiptGenerator: React.FC<ReceiptGeneratorProps & { settings: StoreSettings }> = ({ order, product, cartTotalMWK = 0, onClose, onNotify, settings }) => {
  const [receiptNumber, setReceiptNumber] = useState('050');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [receivedFrom, setReceivedFrom] = useState('');
  const [sumOf, setSumOf] = useState('');
  const [paymentPurpose, setPaymentPurpose] = useState(product?.name ?? 'Goods/Services');
  const [amountKwacha, setAmountKwacha] = useState(String(cartTotalMWK || (product?.price ?? 0)));
  const [amountCents, setAmountCents] = useState('00');
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    const storedNumber = window.localStorage.getItem('store_receipt_number');
    const initialNumber = storedNumber ? Number(storedNumber) : 50;
    setReceiptNumber(padReceiptNumber(initialNumber));
  }, []);

  useEffect(() => {
    if (order) {
      setDate(order.date || new Date().toISOString().split('T')[0]);
      setReceivedFrom(order.customerName || '');
      setPaymentPurpose(isGenericOrderDescription(order.product) ? 'Device purchase' : order.product);
      const totalKwacha = Math.floor(order.total || 0);
      const totalCents = Math.round(((order.total || 0) - totalKwacha) * 100);
      setAmountKwacha(String(totalKwacha));
      setAmountCents(String(totalCents).padStart(2, '0'));
    } else if (product) {
      setPaymentPurpose(product.name);
    }
  }, [order, product]);

  const amountWords = useMemo(() => {
    if (sumOf.trim()) return sumOf.trim();
    const kwacha = Math.abs(Number(amountKwacha) || 0);
    const cents = Math.abs(Number(amountCents) || 0);
    const kwachaWords = sharedNumberToWords(kwacha);
    const centWords = cents ? ` and ${cents}/100` : '';
    return `${kwachaWords}${centWords}`;
  }, [amountKwacha, amountCents, sumOf]);

  const handleSaveRecord = () => {
    const stored = window.localStorage.getItem('store_receipts');
    const receipts: ReceiptRecord[] = stored ? JSON.parse(stored) : [];
    const record: ReceiptRecord = {
      receiptNumber,
      date,
      receivedFrom,
      amountKwacha,
      amountCents,
      amountWords,
      purpose: paymentPurpose,
      productName: product?.name ?? 'General Receipt',
      createdAt: new Date().toISOString(),
    };
    receipts.unshift(record);
    window.localStorage.setItem('store_receipts', JSON.stringify(receipts));
    const nextNumber = padReceiptNumber(Number(receiptNumber) + 1);
    window.localStorage.setItem('store_receipt_number', String(Number(receiptNumber) + 1));
    setReceiptNumber(nextNumber);
    setSavedCount(receipts.length);
    onNotify?.(`Saved receipt ${record.receiptNumber} locally (${receipts.length} records)`);
  };

  const handleDownloadPDF = async () => {
    await downloadReceiptPdf({
      receiptNumber,
      date,
      customerName: receivedFrom,
      amountKwacha,
      amountCents,
      amountWords,
      purpose: paymentPurpose,
      settings,
    });
    onNotify?.(`Downloaded receipt ${receiptNumber} as PDF`);
    handleSaveRecord();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-black/50 p-4 backdrop-blur-sm">
      <div className="mx-auto min-h-[95vh] max-w-4xl rounded-[32px] bg-white p-6 shadow-2xl ring-1 ring-black/5 sm:p-8">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.3em] text-slate-500">{settings.businessName}</p>
              <h2 className="text-3xl font-black tracking-tight text-slate-950">Compact Cash Receipt</h2>
            </div>
            <button
              onClick={onClose}
              className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
            <div className="rounded-[26px] border border-slate-300 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-2 gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-600">
                <div>
                  <div className="text-slate-500 mb-1">Receipt No.</div>
                  <div className="text-base font-bold text-slate-900">{receiptNumber}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 mb-1">Date</div>
                  <div className="text-base font-bold text-slate-900">{date}</div>
                </div>
              </div>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <div className="text-[11px] uppercase tracking-[0.2em] text-slate-500">Received from</div>
                <div className="mt-2 text-sm font-semibold text-slate-900">{receivedFrom || 'Guest Buyer'}</div>
              </div>
              <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
                <div className="text-[11px] uppercase tracking-[0.2em] text-slate-500">The sum of</div>
                <div className="mt-2 text-sm font-semibold text-slate-900">{amountWords} Kwacha</div>
              </div>
              <div className="mt-4 rounded-2xl border border-slate-300 bg-slate-50 p-3">
                <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm font-bold text-slate-900">
                  <div className="rounded-xl border border-slate-300 bg-white px-3 py-2">K {amountKwacha || '0'}</div>
                  <div className="rounded-xl border border-slate-300 bg-white px-3 py-2">: {amountCents.padStart(2, '0')}</div>
                </div>
              </div>
              <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
                <div className="text-[11px] uppercase tracking-[0.2em] text-slate-500">Being payment for</div>
                <div className="mt-2 text-sm font-semibold text-slate-900">{paymentPurpose}</div>
              </div>
              <div className="mt-4 text-right text-[11px] italic text-slate-600">With Thanks</div>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-slate-500">
              {savedCount > 0 ? `${savedCount} receipt record(s) stored locally.` : 'Receipt records are saved to browser storage.'}
            </div>
            <div className="grid w-full grid-cols-1 gap-3 sm:w-auto sm:grid-cols-2">
              <button
                type="button"
                onClick={handleDownloadPDF}
                className="rounded-2xl border border-slate-900 bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Download PDF
              </button>
              <button
                type="button"
                onClick={handleSaveRecord}
                className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-200"
              >
                Save Record
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export { ReceiptGenerator };
