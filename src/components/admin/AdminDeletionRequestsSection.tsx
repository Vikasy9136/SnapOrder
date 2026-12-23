import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import {
  fetchDataDeletionRequests,
  updateDataDeletionRequestStatus,
} from '../../services/complianceService';
import type { DataDeletionRequest, DeletionRequestStatus } from '../../types';

const STATUS_BADGE: Record<DeletionRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  processing: 'bg-sky-50 text-sky-800 border-sky-200',
  completed: 'bg-emerald-50 text-[#0C831F] border-emerald-200',
};

export const AdminDeletionRequestsSection: React.FC = () => {
  const [requests, setRequests] = useState<DataDeletionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchDataDeletionRequests();
    setRequests(res.requests);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async (req: DataDeletionRequest, status: DeletionRequestStatus) => {
    setBusyId(req.id);
    setFeedback(null);
    const res = await updateDataDeletionRequestStatus(req.id, status);
    setBusyId(null);
    if (res.error) {
      setFeedback({ type: 'err', text: res.error });
      return;
    }
    setRequests((prev) =>
      prev.map((item) =>
        item.id === req.id
          ? {
              ...item,
              status,
              completedAt: status === 'completed' ? new Date().toISOString() : undefined,
            }
          : item
      )
    );
    setFeedback({
      type: 'ok',
      text: `Request #${req.requestCode} marked as ${status}.`,
    });
  };

  const pendingCount = requests.filter((r) => r.status !== 'completed').length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900">
              Data Deletion Requests (DPDP Compliance)
            </h3>
            {pendingCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                {pendingCount} open
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Submitted via <span className="font-mono">/delete-data</span>. Erase personal details in
            Supabase Auth/tables before marking completed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {feedback && (
        <div
          className={`mx-5 mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-[#065F46]'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-500">Loading compliance requests...</div>
      ) : requests.length === 0 ? (
        <div className="p-6 text-center space-y-1">
          <ShieldAlert className="w-6 h-6 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-700">No data deletion requests</p>
          <p className="text-xs text-slate-500">
            Requests submitted from the public <span className="font-mono">/delete-data</span> page
            will appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {requests.map((req) => (
            <div
              key={req.id}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    #{req.requestCode}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[req.status]}`}
                  >
                    {req.status}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    {req.accountType === 'shop_owner' ? 'Shop Owner' : 'Customer'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {req.fullName}{' '}
                  <span className="font-mono text-xs font-normal text-slate-500">
                    · {req.contactIdentifier}
                  </span>
                </p>
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    {new Date(req.requestedAt).toLocaleString('en-IN')}
                  </span>
                  {req.reason && <span>· Reason: {req.reason}</span>}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {req.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleStatusChange(req, 'processing')}
                    className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-60 cursor-pointer"
                  >
                    Mark Processing
                  </button>
                )}
                {req.status !== 'completed' ? (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleStatusChange(req, 'completed')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0C831F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a6b19] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Mark Completed
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C831F]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Completed
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
