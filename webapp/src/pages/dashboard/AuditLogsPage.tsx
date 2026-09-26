import React, { useState, useMemo } from 'react';
import { ShieldCheck, Search, Filter, Terminal, User, FileText } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';

interface AuditLogsPageProps {
  onNavigate: (route: string) => void;
}

export const AuditLogsPage: React.FC<AuditLogsPageProps> = ({ onNavigate }) => {
  const { auditLogs, currentUser } = useInventoryStore();
  const [search, setSearch] = useState('');
  const [selectedEntity, setSelectedEntity] = useState<string>('all');
  const [inspectedLog, setInspectedLog] = useState<any | null>(null);

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      if (selectedEntity !== 'all' && log.entity_type !== selectedEntity) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          log.action.toLowerCase().includes(q) ||
          log.entity_type.toLowerCase().includes(q) ||
          (log.entity_id && log.entity_id.toLowerCase().includes(q)) ||
          Boolean(log.user_name && log.user_name.toLowerCase().includes(q)) ||
          Boolean(log.ip_address && log.ip_address.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [auditLogs, search, selectedEntity]);

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-cyan-400" />
            Administrative Audit Trail
          </h1>
          <p className="text-slate-400 mt-0.5">
            Immutable SOC2-ready transaction compliance log of system operations, edits & permissions
          </p>
        </div>

        <span className="font-mono text-cyan-400 bg-cyan-950/60 border border-cyan-800/80 px-2.5 py-1 rounded">
          {auditLogs.length} Logged Security Events
        </span>
      </div>

      {/* Filter Row */}
      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search action, user, entity ID, or IP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
          />
        </div>

        <select
          value={selectedEntity}
          onChange={(e) => setSelectedEntity(e.target.value)}
          className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-slate-300 focus:outline-hidden"
        >
          <option value="all">All Entity Types</option>
          <option value="product">Products</option>
          <option value="movement">Movements</option>
          <option value="transfer">Transfers</option>
          <option value="category">Categories</option>
          <option value="supplier">Suppliers</option>
          <option value="location">Locations</option>
          <option value="user">Users</option>
        </select>
      </div>

      {/* Log Table */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-medium">
                <th className="p-3">Action</th>
                <th className="p-3">Entity Type</th>
                <th className="p-3">Operator</th>
                <th className="p-3">Role</th>
                <th className="p-3">IP Address</th>
                <th className="p-3">Payload Diff</th>
                <th className="p-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/40 transition font-mono">
                  <td className="p-3 font-semibold text-cyan-300">{log.action}</td>
                  <td className="p-3 text-slate-300 capitalize">{log.entity_type}</td>
                  <td className="p-3 text-white font-sans">{log.user_name}</td>
                  <td className="p-3">
                    <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                      {log.user_role}
                    </span>
                  </td>
                  <td className="p-3 text-slate-400">{log.ip_address}</td>
                  <td className="p-3 font-sans">
                    {(log.previous_values || log.new_values || log.changes_old || log.changes_new) ? (
                      <button
                        onClick={() => setInspectedLog(log)}
                        className="text-[11px] text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Inspect Diff
                      </button>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="p-3 text-right text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* JSON Diff Inspector Modal */}
      {inspectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-2xl text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">
                Audit Event Diff: {inspectedLog.action}
              </h3>
              <button
                onClick={() => setInspectedLog(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 space-y-3 font-mono text-xs">
              {(inspectedLog.previous_values || inspectedLog.changes_old) && (
                <div>
                  <span className="text-red-400 font-semibold block mb-1">State Prior:</span>
                  <pre className="p-2.5 rounded bg-slate-950 text-red-300 border border-slate-800 overflow-x-auto">
                    {JSON.stringify(inspectedLog.previous_values || inspectedLog.changes_old, null, 2)}
                  </pre>
                </div>
              )}
              {(inspectedLog.new_values || inspectedLog.changes_new) && (
                <div>
                  <span className="text-emerald-400 font-semibold block mb-1">State Committed:</span>
                  <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 border border-slate-800 overflow-x-auto">
                    {JSON.stringify(inspectedLog.new_values || inspectedLog.changes_new, null, 2)}
                  </pre>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setInspectedLog(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 text-white font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
