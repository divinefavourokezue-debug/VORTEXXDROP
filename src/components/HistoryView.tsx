import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { TransferHistoryRecord } from '../types/vortexx';
import { formatBytes } from '../utils/device';
import { DeviceIcon, FileCategoryIcon } from './DeviceIcon';

type HistoryTab = 'sent' | 'received' | 'failed' | 'cancelled';

interface HistoryViewProps {
  history: TransferHistoryRecord[];
  onClearHistory: () => void;
  onGoToShare: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onClearHistory,
  onGoToShare,
}) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('sent');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const counts = useMemo(
    () => ({
      sent: history.filter((r) => r.direction === 'sent' && r.status === 'completed').length,
      received: history.filter((r) => r.direction === 'received' && r.status === 'completed').length,
      failed: history.filter((r) => r.status === 'failed').length,
      cancelled: history.filter((r) => r.status === 'cancelled' || r.status === 'declined').length,
    }),
    [history]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      const matchesTab =
        (activeTab === 'sent' && item.direction === 'sent' && item.status === 'completed') ||
        (activeTab === 'received' && item.direction === 'received' && item.status === 'completed') ||
        (activeTab === 'failed' && item.status === 'failed') ||
        (activeTab === 'cancelled' && (item.status === 'cancelled' || item.status === 'declined'));

      if (!matchesTab) return false;
      if (!q) return true;
      return (
        item.fileName.toLowerCase().includes(q) ||
        item.peerDeviceName.toLowerCase().includes(q) ||
        item.fileType.toLowerCase().includes(q)
      );
    });
  }, [history, activeTab, searchQuery]);

  const formatTimestamp = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleString();
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold italic text-[#0B1F4D]">Transfer History</h1>
          <p className="mt-1 text-xs sm:text-sm font-bold italic text-[#1E293B]">
            Local transfer logs only · File contents are never retained on servers
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-1.5">
                <span className="px-2 text-xs font-bold italic text-[#991B1B]">Clear all local records?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="min-h-[34px] rounded-lg bg-[#DC2626] px-3 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[34px] rounded-lg px-2.5 text-xs font-bold italic text-[#0B1F4D]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold italic text-[#0B1F4D] hover:border-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#DC2626]/25 bg-white p-1 shadow-xs">
          {[
            { id: 'sent' as HistoryTab, label: 'Sent files', count: counts.sent },
            { id: 'received' as HistoryTab, label: 'Received files', count: counts.received },
            { id: 'failed' as HistoryTab, label: 'Failed', count: counts.failed },
            { id: 'cancelled' as HistoryTab, label: 'Cancelled', count: counts.cancelled },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-bold italic transition-colors whitespace-nowrap ${
                  active ? 'bg-[#DC2626] text-white shadow-xs shadow-red-600/20' : 'text-[#0B1F4D] hover:bg-[#FEF2F2] hover:text-[#DC2626]'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#DC2626]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files or devices..."
            aria-label="Search transfer history"
            className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-bold italic text-[#0B1F4D] placeholder:text-slate-500 focus:border-[#DC2626] focus:outline-none"
          />
        </div>
      </div>

      {/* Records List */}
      <div className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-sm">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <p className="text-sm font-bold italic text-[#0B1F4D]">
              No {activeTab === 'sent' ? 'sent' : activeTab === 'received' ? 'received' : activeTab} transfers found
            </p>
            <p className="max-w-sm text-xs font-bold italic text-[#1E293B]">
              {searchQuery
                ? 'Try clearing your search filter.'
                : 'Completed and interrupted peer-to-peer transfers will be logged here automatically.'}
            </p>
            {history.length === 0 && (
              <button
                type="button"
                onClick={onGoToShare}
                className="mt-2 min-h-[40px] rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold italic text-white hover:bg-[#B91C1C] transition-colors shadow-sm shadow-red-600/20"
              >
                Start a Transfer
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-300 bg-[#FEF2F2]/60 text-xs font-extrabold italic text-[#0B1F4D]">
                  <th className="py-3.5 pl-5 pr-3">File</th>
                  <th className="py-3.5 px-3">Type</th>
                  <th className="py-3.5 px-3 text-right">Size</th>
                  <th className="py-3.5 px-3">Device</th>
                  <th className="py-3.5 px-3">Date &amp; Time</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FEF2F2]/40 transition-colors">
                    <td className="py-3.5 pl-5 pr-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
                          <FileCategoryIcon category={item.category} className="h-4 w-4" />
                        </div>
                        <span className="truncate max-w-[220px] font-bold italic text-[#0B1F4D]">
                          {item.fileName}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs font-bold italic text-[#1E293B] max-w-[140px] truncate">
                      {item.fileType}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-tabular text-xs text-[#0B1F4D] whitespace-nowrap">
                      {formatBytes(item.fileSize)}
                    </td>
                    <td className="py-3.5 px-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#0B1F4D] whitespace-nowrap">
                        {item.direction === 'sent' ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                        )}
                        <DeviceIcon type={item.peerDeviceType} className="h-3.5 w-3.5 text-[#1E3A8A]" />
                        {item.peerDeviceName}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono-tabular text-xs text-[#1E293B] whitespace-nowrap">
                      {formatTimestamp(item.timestamp)}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      {item.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#1D4ED8]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Completed
                        </span>
                      ) : item.status === 'failed' ? (
                        <span
                          title={item.errorReason}
                          className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#DC2626]"
                        >
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold italic text-[#0B1F4D]">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.status === 'declined' ? 'Declined' : 'Cancelled'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
