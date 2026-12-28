import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Copy, Send, Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { auth } from '../firebase';
import type {
  PaymentRecord,
  PropertyRecord,
  SmsCategory,
  SmsLogRecord,
  SmsTemplateRecord,
  UnitRecord,
} from '../types';
import {
  formatBDT,
  formatBillingMonth,
  formatShortDate,
  getDueDateStatus,
  getUnitExpectedTotal,
  interpolateSmsTemplate,
} from '../lib/format';

interface GatewayStatus {
  configured: boolean;
  provider: string;
  senderConfigured: boolean;
  requiredEnvVars: string[];
  staticHost?: boolean;
}

const SMS_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

interface Props {
  properties: PropertyRecord[];
  units: UnitRecord[];
  payments: PaymentRecord[];
  templates: SmsTemplateRecord[];
  smsLogs: SmsLogRecord[];
  selectedPropertyId: string;
  selectedMonth: string;
  onSaveTemplate: (
    data: Omit<SmsTemplateRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteTemplate: (template: SmsTemplateRecord) => Promise<void>;
  onLogSms: (log: Omit<SmsLogRecord, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function SmsCenterView({
  properties,
  units,
  payments,
  templates,
  smsLogs,
  selectedPropertyId,
  selectedMonth,
  onSaveTemplate,
  onDeleteTemplate,
  onLogSms,
  onNotify,
}: Props) {
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatus | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [sendingUnitId, setSendingUnitId] = useState<string | null>(null);
  const [batchSending, setBatchSending] = useState(false);

  // Template creator
  const [newTplName, setNewTplName] = useState('');
  const [newTplCat, setNewTplCat] = useState<SmsCategory>('custom');
  const [newTplBody, setNewTplBody] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function checkStatus() {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const resp = await fetch(`${SMS_API_BASE}/api/sms/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok || !contentType.includes('application/json')) {
          if (!cancelled) {
            setGatewayStatus({
              configured: false,
              provider: 'textbee',
              senderConfigured: false,
              requiredEnvVars: [],
              staticHost: true,
            });
          }
          return;
        }
        const data = (await resp.json()) as GatewayStatus;
        if (!cancelled) setGatewayStatus(data);
      } catch {
        if (!cancelled) {
          setGatewayStatus({
            configured: false,
            provider: 'textbee',
            senderConfigured: false,
            requiredEnvVars: [],
            staticHost: true,
          });
        }
      }
    }
    checkStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.category === 'late_rent') ||
    templates[0] ||
    null;

  const reminderQueue = useMemo(() => {
    const scopeUnits = units.filter(
      (u) =>
        u.status === 'occupied' &&
        (selectedPropertyId === 'all' || u.propertyId === selectedPropertyId)
    );
    const monthPay = payments.filter((p) => p.billingMonth === selectedMonth);
    return scopeUnits
      .map((u) => {
        const prop = properties.find((p) => p.id === u.propertyId);
        const dueDay = prop?.dueDay || 10;
        const expected = getUnitExpectedTotal(u);
        const paid = monthPay
          .filter((p) => p.unitId === u.id)
          .reduce((s, p) => s + p.tenantTotalPaid, 0);
        const due = Math.max(expected - paid, 0);
        const dueState = getDueDateStatus(selectedMonth, dueDay);
        const body = activeTemplate
          ? interpolateSmsTemplate(activeTemplate.body, {
              tenant: u.tenantName || 'Tenant',
              unit: u.unitLabel,
              property: prop?.name || 'Market',
              amount: formatBDT(due),
              dueDate: `${dueDay}th`,
              month: formatBillingMonth(selectedMonth),
            })
          : `Dear ${u.tenantName || 'Tenant'}, rent of ${formatBDT(due)} for ${u.unitLabel} is due on the ${dueDay}th.`;
        return { unit: u, property: prop, due, dueDay, dueState, preview: body };
      })
      .filter((item) => item.due > 0);
  }, [units, payments, properties, selectedPropertyId, selectedMonth, activeTemplate]);

  async function dispatchSms(item: (typeof reminderQueue)[number]) {
    if (!item.unit.tenantPhone?.trim()) {
      onNotify('error', `Add a phone number for ${item.unit.unitLabel} in Units & Leases first.`);
      return;
    }
    setSendingUnitId(item.unit.id);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        onNotify('error', 'Please sign in again to send SMS.');
        return;
      }
      const resp = await fetch(`${SMS_API_BASE}/api/sms/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: item.unit.tenantPhone.trim(),
          message: item.preview,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('application/json')) {
        await onLogSms({
          propertyId: item.unit.propertyId,
          unitId: item.unit.id,
          recipientName: item.unit.tenantName || item.unit.unitLabel,
          recipientPhone: item.unit.tenantPhone.trim(),
          message: item.preview,
          status: 'not_configured',
          providerResponse: 'Static hosting detected. Copy and send from your phone or connect an SMS backend URL.',
          sentDate: new Date().toISOString().slice(0, 10),
        });
        onNotify('info', 'Direct SMS requires a backend server. Reminder logged—use Copy Text to send from your phone.');
        return;
      }
      const result = (await resp.json()) as {
        ok: boolean;
        status: 'sent' | 'failed' | 'not_configured';
        detail: string;
      };
      await onLogSms({
        propertyId: item.unit.propertyId,
        unitId: item.unit.id,
        recipientName: item.unit.tenantName || item.unit.unitLabel,
        recipientPhone: item.unit.tenantPhone.trim(),
        message: item.preview,
        status: result.status,
        providerResponse: (result.detail || '').slice(0, 290),
        sentDate: new Date().toISOString().slice(0, 10),
      });
      if (result.ok) {
        onNotify('success', `SMS sent to ${item.unit.tenantName || item.unit.unitLabel}.`);
      } else if (result.status === 'not_configured') {
        onNotify('info', 'Logged reminder. Configure SMS gateway API keys in Settings → Secrets to send live SMS.');
      } else {
        onNotify('error', `SMS failed: ${result.detail}`);
      }
    } catch {
      await onLogSms({
        propertyId: item.unit.propertyId,
        unitId: item.unit.id,
        recipientName: item.unit.tenantName || item.unit.unitLabel,
        recipientPhone: item.unit.tenantPhone.trim(),
        message: item.preview,
        status: 'not_configured',
        providerResponse: 'SMS backend unreachable. Copy and send manually or set VITE_API_BASE_URL.',
        sentDate: new Date().toISOString().slice(0, 10),
      });
      onNotify('info', 'SMS server unavailable on static hosting. Reminder logged—use Copy Text to send manually.');
    } finally {
      setSendingUnitId(null);
    }
  }

  async function sendBatchOverdue() {
    const ready = reminderQueue.filter((item) => item.unit.tenantPhone?.trim());
    if (ready.length === 0) {
      onNotify('info', 'No unpaid tenants have phone numbers saved yet.');
      return;
    }
    setBatchSending(true);
    try {
      for (const item of ready) {
        await dispatchSms(item);
      }
    } finally {
      setBatchSending(false);
    }
  }

  async function handleCopyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', 'Reminder message copied to clipboard.');
    } catch {
      onNotify('error', 'Clipboard permission unavailable.');
    }
  }

  async function handleAddTemplate(e: FormEvent) {
    e.preventDefault();
    if (!newTplName.trim() || !newTplBody.trim()) return;
    await onSaveTemplate({
      name: newTplName.trim(),
      category: newTplCat,
      body: newTplBody.trim(),
    });
    setNewTplName('');
    setNewTplBody('');
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Gateway Configuration Status Banner */}
      <div
        className={`px-4 py-3.5 rounded-xl border flex flex-wrap items-start justify-between gap-3 text-xs ${
          gatewayStatus?.configured
            ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#065f46]'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {gatewayStatus?.configured ? (
            <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#b45309] shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">
              {gatewayStatus?.configured
                ? 'TextBee SMS Connected'
                : gatewayStatus?.staticHost
                  ? 'Manual SMS Mode (Static Hosting)'
                  : 'TextBee SMS Not Connected Yet'}
            </p>
            <p className="mt-0.5 opacity-90">
              {gatewayStatus?.configured
                ? 'Reminders send directly through your connected TextBee Android phone.'
                : gatewayStatus?.staticHost
                  ? 'GitHub Pages hosts the frontend only, so live TextBee sending is disabled unless VITE_API_BASE_URL points to a backend server. You can still use Copy Text and track delivery logs here.'
                  : 'Add TEXTBEE_API_KEY in AI Studio Secrets (Settings tab explains the 3 quick steps) to start sending real SMS.'}
            </p>
          </div>
        </div>
      </div>

      {/* Automated Due / Late Reminder Queue */}
      <section className="ui-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e8ede9] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold font-display text-[#0f1a17]">
              Automated Reminder Queue · {formatBillingMonth(selectedMonth)}
            </h3>
            <p className="text-xs text-[#6a7c76] mt-0.5">
              {reminderQueue.length} unpaid tenant(s) detected for this billing period.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeTemplate?.id || ''}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#dce4e0] rounded-md bg-white text-[#0f1a17]"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={batchSending || reminderQueue.length === 0}
              onClick={sendBatchOverdue}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium ui-btn-primary rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {batchSending ? 'Sending...' : 'Send to All with Phone'}
            </button>
          </div>
        </div>

        {/* Mobile stacked cards */}
        <div className="md:hidden divide-y divide-[#edf1ef]">
          {reminderQueue.map((item) => (
            <div key={item.unit.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-[#0f1a17]">{item.unit.unitLabel}</div>
                  <div className="text-xs text-[#52635e]">{item.unit.tenantName}</div>
                  <div className="text-xs font-mono text-[#6a7c76] mt-0.5">
                    {item.unit.tenantPhone || 'Missing phone'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums font-semibold text-[#b91c1c] shrink-0">
                  {formatBDT(item.due)}
                </div>
              </div>
              <p className="text-xs text-[#33413d] bg-[#f8faf9] border border-[#dce4e0] rounded-md p-2.5 leading-relaxed">
                {item.preview}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleCopyText(item.preview)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-[#33413d] bg-white border border-[#dce4e0] rounded-md hover:bg-[#f8faf9] transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Text
                </button>
                <button
                  type="button"
                  disabled={sendingUnitId === item.unit.id}
                  onClick={() => dispatchSms(item)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium ui-btn-primary rounded-md disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send SMS
                </button>
              </div>
            </div>
          ))}
          {reminderQueue.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-[#6a7c76]">
              All occupied units are paid for {formatBillingMonth(selectedMonth)}.
            </div>
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#e8ede9] bg-[#f8faf9] text-xs font-medium text-[#52635e]">
                <th className="text-left px-5 py-2.5">Tenant / Unit</th>
                <th className="text-left px-3 py-2.5">Phone</th>
                <th className="text-right px-3 py-2.5">Due</th>
                <th className="text-left px-3 py-2.5">Message Preview</th>
                <th className="text-right px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ef]">
              {reminderQueue.map((item) => (
                <tr key={item.unit.id} className="align-top hover:bg-[#f8faf9] transition-colors">
                  <td className="px-5 py-3 whitespace-nowrap">
                    <div className="font-medium text-[#0f1a17]">{item.unit.unitLabel}</div>
                    <div className="text-xs text-[#6a7c76]">{item.unit.tenantName}</div>
                  </td>
                  <td className="px-3 py-3 text-xs font-mono text-[#52635e] whitespace-nowrap">
                    {item.unit.tenantPhone || 'Missing phone'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#b91c1c] whitespace-nowrap">
                    {formatBDT(item.due)}
                  </td>
                  <td className="px-3 py-3 text-xs text-[#33413d] max-w-md leading-relaxed">
                    {item.preview}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(item.preview)}
                        title="Copy SMS text"
                        className="p-1.5 text-[#52635e] hover:text-[#065f46] rounded hover:bg-[#ecfdf5] transition-colors"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={sendingUnitId === item.unit.id}
                        onClick={() => dispatchSms(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium ui-btn-primary rounded disabled:opacity-50"
                      >
                        <Send className="w-3 h-3" />
                        Send
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {reminderQueue.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-sm text-[#6a7c76]">
                    All occupied units are paid for {formatBillingMonth(selectedMonth)}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Templates + Delivery Log */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="ui-card p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold font-display text-[#0f1a17]">Custom SMS Templates</h3>
            <p className="text-xs text-[#6a7c76] mt-0.5">
              Variables: {'{tenant}'}, {'{unit}'}, {'{property}'}, {'{amount}'}, {'{dueDate}'}, {'{month}'}
            </p>
          </div>
          <div className="space-y-2.5">
            {templates.map((t) => (
              <div key={t.id} className="bg-[#f8faf9] border border-[#dce4e0] rounded-lg p-3 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-semibold text-[#0f1a17]">{t.name}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteTemplate(t)}
                    className="text-[#6a7c76] hover:text-[#b91c1c] transition-colors"
                    title="Delete template"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[#33413d] leading-relaxed">{t.body}</p>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddTemplate} className="pt-3 border-t border-[#e8ede9] space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="Template name"
                required
                className="px-3 py-1.5 text-xs border border-[#dce4e0] rounded-md text-[#0f1a17]"
              />
              <select
                value={newTplCat}
                onChange={(e) => setNewTplCat(e.target.value as SmsCategory)}
                className="px-3 py-1.5 text-xs border border-[#dce4e0] rounded-md bg-white text-[#0f1a17]"
              >
                <option value="due_soon">Due Soon</option>
                <option value="late_rent">Late Rent</option>
                <option value="payment_received">Payment Received</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={newTplBody}
              onChange={(e) => setNewTplBody(e.target.value)}
              placeholder="Dear {tenant}, your rent of {amount} for {unit} is due on {dueDate}."
              required
              className="w-full px-3 py-1.5 text-xs border border-[#dce4e0] rounded-md text-[#0f1a17]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ui-btn-primary rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Template
            </button>
          </form>
        </section>

        <section className="ui-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e8ede9]">
            <h3 className="text-sm font-semibold font-display text-[#0f1a17]">Delivery Log ({smsLogs.length})</h3>
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-[#edf1ef]">
            {smsLogs
              .slice()
              .sort((a, b) => b.sentDate.localeCompare(a.sentDate))
              .map((log) => (
                <div key={log.id} className="px-5 py-3 text-xs hover:bg-[#f8faf9] transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0f1a17]">
                      {log.recipientName} · <span className="font-mono font-normal text-[#6a7c76]">{log.recipientPhone}</span>
                    </span>
                    <span
                      className={`font-medium capitalize ${
                        log.status === 'sent'
                          ? 'text-[#047857]'
                          : log.status === 'failed'
                            ? 'text-[#b91c1c]'
                            : 'text-[#b45309]'
                      }`}
                    >
                      {log.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[#33413d] mt-1">{log.message}</p>
                  <p className="text-[11px] text-[#6a7c76] mt-1">
                    {formatShortDate(log.sentDate)}
                    {log.providerResponse ? ` · ${log.providerResponse}` : ''}
                  </p>
                </div>
              ))}
            {smsLogs.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-[#6a7c76]">
                No SMS reminders dispatched yet.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
