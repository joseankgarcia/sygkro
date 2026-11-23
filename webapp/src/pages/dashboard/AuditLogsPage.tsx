import React, { useState, useMemo } from 'react';
import { WorkspaceDialog } from '@/components/layout/WorkspaceDialog';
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h1 className="app-page-title flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-accent" />
            Administrative Audit Trail
          </h1>
          <p className="app-page-description">
            Immutable SOC2-ready transaction compliance log of system operations, edits & permissions
          </p>
        </div>

        <span className="font-mono text-accent bg-accent-surface/60 border border-accent-border-muted/80 px-2.5 py-1 rounded">
          {auditLogs.length} Logged Security Events
        </span>
      </div>

      {/* Filter Row */}
      <div className="p-4 app-panel flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search action, user, entity ID, or IP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="app-field w-full pl-9 pr-4"
          />
        </div>

        <select
          value={selectedEntity}
          onChange={(e) => setSelectedEntity(e.target.value)}
          className="app-field max-w-full"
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
      <div className="app-panel overflow-hidden shadow-xs">
        <div className="app-scroll-region overflow-x-auto" role="region" aria-label="Audit activity table" tabIndex={0}>
          <table className="app-table min-w-max w-full">
            <thead>
              <tr className="border-b border-border bg-panel-inset/70 text-muted font-medium">
                <th className="p-3">Action</th>
                <th className="p-3">Entity Type</th>
                <th className="p-3">Operator</th>
                <th className="p-3">Role</th>
                <th className="p-3">IP Address</th>
                <th className="p-3">Payload Diff</th>
                <th className="p-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-card-hover/40 transition font-mono">
                  <td className="p-3 font-semibold text-accent-muted">{log.action}</td>
                  <td className="p-3 text-secondary capitalize">{log.entity_type}</td>
                  <td className="p-3 text-primary font-sans">{log.user_name}</td>
                  <td className="p-3">
                    <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-card-hover text-muted border border-border-strong">
                      {log.user_role}
                    </span>
                  </td>
                  <td className="p-3 text-muted">{log.ip_address}</td>
                  <td className="p-3 font-sans">
                    {(log.previous_values || log.new_values || log.changes_old || log.changes_new) ? (
                      <button
                        onClick={(event) => { event.currentTarget.focus(); setInspectedLog(log); }}
                        className="text-[11px] text-accent hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Inspect Diff
                      </button>
                    ) : (
                      <span className="text-muted-subtle">—</span>
                    )}
                  </td>
                  <td className="p-3 text-right text-muted whitespace-nowrap">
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
        <WorkspaceDialog titleId="audit-diff-title" onClose={() => setInspectedLog(null)} className="max-w-lg p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 id="audit-diff-title" className="app-section-title">
              Audit Event Diff: {inspectedLog.action}
            </h2>
            <button
              onClick={() => setInspectedLog(null)}
              type="button" aria-label="Close dialog" className="app-icon-button"
            >
              ✕
            </button>
          </div>
          <div className="mt-4 space-y-3 font-mono text-xs">
            {(inspectedLog.previous_values || inspectedLog.changes_old) && (
              <div>
                <span className="text-danger font-semibold block mb-1">State Prior:</span>
                <pre className="p-2.5 rounded bg-panel-inset text-danger-muted border border-border overflow-x-auto">
                  {JSON.stringify(inspectedLog.previous_values || inspectedLog.changes_old, null, 2)}
                </pre>
              </div>
            )}
            {(inspectedLog.new_values || inspectedLog.changes_new) && (
              <div>
                <span className="text-success font-semibold block mb-1">State Committed:</span>
                <pre className="p-2.5 rounded bg-panel-inset text-success-muted border border-border overflow-x-auto">
                  {JSON.stringify(inspectedLog.new_values || inspectedLog.changes_new, null, 2)}
                </pre>
              </div>
            )}
          </div>
          <div className="mt-5 flex justify-end">
            <button
              onClick={() => setInspectedLog(null)}
              className="app-button-secondary"
            >
              Close
            </button>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
};
