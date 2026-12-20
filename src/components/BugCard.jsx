import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { MessageSquare, Paperclip, Edit3 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function BugCard({ bug, hideStatus = false }) {
  const navigate = useNavigate();
  const { currentUser, userProfile } = useAuth();
  const isAdmin = ['Admin', 'org_admin', 'super_admin', 'Superadmin', 'Manager'].includes(userProfile?.role);
  const basePath = isAdmin ? '/admin' : userProfile?.role === 'Developer' ? '/dev' : '/qa';

  const timeAgo = bug.createdAt?.seconds
    ? formatDistanceToNow(new Date(bug.createdAt.seconds * 1000), { addSuffix: true })
    : 'Recently';

  const bugKey = bug.bugKey || (bug.id?.slice(-6).toUpperCase() || 'BUG');

  const canEdit = isAdmin || bug.reportedBy === currentUser?.uid;

  // Map status to glow colors
  const statusGlow = {
    Open: '#6366f1',
    'In Progress': '#f59e0b',
    Done: '#10b981',
    Resolved: '#8aaad4',
    Reopened: '#ef4444',
    Reopen: '#ef4444',
    Reproduced: '#ec4899',
  };

  // Statuses that should show a pulsing dot
  const activeStatuses = new Set(['Open', 'In Progress', 'Reopened', 'Reopen']);

  const statusColor = statusGlow[bug.status] || '#6366f1';

  return (
    <article
      className="bug-card-premium"
      style={{ '--status-color': statusColor }}
      onClick={() => navigate(`${basePath}/bugs/${bug.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`${basePath}/bugs/${bug.id}`)}
    >
      <div className="bug-card-header">
        {/* Left: status dot + ID + project — clamp with overflow hidden */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, overflow: 'hidden', flex: 1 }}>
          <div 
            className="status-dot-glow" 
            data-active={activeStatuses.has(bug.status) ? 'true' : undefined}
            style={{ 
              backgroundColor: statusGlow[bug.status] || '#6366f1',
              boxShadow: `0 0 6px ${statusGlow[bug.status] || '#6366f1'}90`,
              flexShrink: 0
            }} 
          />
          <span className="bug-card-id-text">#{bugKey}</span>
          {bug.projectName && (
            <span className="bug-card-project-pill">{bug.projectName}</span>
          )}
        </div>
        {/* Right: priority + optional edit — never wraps */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginLeft: 6 }}>
          <div className={`priority-tag priority-${bug.priority?.toLowerCase() || 'medium'}`}>
            {bug.priority || 'Medium'}
          </div>
          {canEdit && (
            <button 
              className="card-edit-btn"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`${basePath}/bugs/${bug.id}/edit`);
              }}
              title="Edit Bug"
            >
              <Edit3 size={11} />
            </button>
          )}
        </div>
      </div>

      <h3 className="bug-card-title-premium" title={bug.title}>{bug.title}</h3>

      {/* Tags */}
      {bug.tags && bug.tags.length > 0 && (
        <div className="bug-card-tags">
          {bug.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="minimal-tag">{tag}</span>
          ))}
          {bug.tags.length > 2 && (
            <span className="minimal-tag minimal-tag-more">+{bug.tags.length - 2}</span>
          )}
        </div>
      )}

      <div className="bug-card-footer-premium">
        {bug.assigneeName ? (
          <div className="bug-card-assignee-pill" title={bug.assigneeName}>
            <img
              src={`https://ui-avatars.com/api/?name=${encodeURIComponent(bug.assigneeName)}&background=5b6cff&color=fff&size=24`}
              alt={bug.assigneeName}
              className="assignee-avatar-sm"
            />
            <span>{bug.assigneeName}</span>
          </div>
        ) : (
          <div className="unassigned-pill">Unassigned</div>
        )}
        
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', flexShrink: 0 }}>
          {!hideStatus && (
            <span className="bug-card-status-text">
              {bug.status}
            </span>
          )}
          {bug.comments?.length > 0 && (
            <div className="meta-icon-group" title={`${bug.comments.length} comments`}>
              <MessageSquare size={12} />
              <span>{bug.comments.length}</span>
            </div>
          )}
          {bug.attachments?.length > 0 && (
            <div className="meta-icon-group" title={`${bug.attachments.length} attachments`}>
              <Paperclip size={12} />
              <span>{bug.attachments.length}</span>
            </div>
          )}
          <span className="bug-card-time-text">{timeAgo}</span>
        </div>
      </div>
    </article>
  );
}
