'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { FiChevronLeft, FiChevronRight, FiSearch, FiShield, FiUser } from 'react-icons/fi';
import { apiPut } from '@/lib/api';
import AsyncSection from '../_components/AsyncSection';
import { useApi } from '../_lib/useApi';

const roleOptions = [
  ['all', 'Tất cả vai trò'],
  ['ADMIN', 'Quản trị viên'],
  ['STAFF', 'Nhân viên'],
  ['SHOP_OWNER', 'Chủ ứng dụng'],
  ['CUSTOMER', 'Khách hàng'],
];

function asMap(overrides) {
  return new Map(overrides.map(({ permissionId, allowed }) => [permissionId, allowed]));
}

function PermissionsEditor({ userId, setHasDraft }) {
  const state = useApi(`/roles/users/${userId}/permissions`);
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState('');
  const [customOnly, setCustomOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [savedConfig, setSavedConfig] = useState(null);

  async function save() {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiPut(`/roles/users/${userId}/permissions`, {
        overrides: Array.from(draft.values, ([permissionId, allowed]) => ({ permissionId, allowed })),
        previousOverrides: draft.previous,
      });
      setSavedConfig(updated);
      setDraft(null);
      setHasDraft(false);
      state.reload();
      setFeedback({ text: 'Đã lưu quyền của tài khoản.' });
    } catch (error) {
      if (error.status === 409) state.reload();
      setFeedback({ error: true, text: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AsyncSection state={state.status === 'loading' && savedConfig ? { ...state, data: savedConfig } : state} minHeight={320}>
      {({ user, permissionGroups, overrides }) => {
        const saved = asMap(overrides);
        const values = draft?.values ?? saved;
        const changed = draft !== null && (values.size !== saved.size
          || [...values].some(([id, allowed]) => saved.get(id) !== allowed));
        const all = permissionGroups.flatMap((group) => group.permissions);
        const allowedCount = all.filter((permission) => permission.applicable && !permission.legacy && (values.get(permission.id) ?? permission.inherited)).length;
        const term = search.trim().toLocaleLowerCase('vi');
        const filtered = permissionGroups.map((group) => ({
          ...group,
          permissions: group.permissions.filter((permission) =>
            (!customOnly || values.has(permission.id))
            && (!term || `${permission.name} ${permission.code}`.toLocaleLowerCase('vi').includes(term))),
        })).filter((group) => group.permissions.length);
        const canEdit = all.some((permission) => !permission.restriction);

        function change(permissionId, value) {
          const next = new Map(values);
          if (value === 'default') next.delete(permissionId);
          else next.set(permissionId, value === 'allow');
          setDraft({ values: next, previous: draft?.previous ?? overrides });
          setHasDraft(next.size !== saved.size || [...next].some(([id, allowed]) => saved.get(id) !== allowed));
          setFeedback(null);
        }

        return (
          <div className="admin-permission-editor">
            <section className="st-panel admin-permission-header">
              <div>
                <h2>{user.fullName}</h2>
                <p className="eht-page-sub">{user.email} · {user.roleName}</p>
                <span className={`eht-badge ${user.isActive ? 'eht-badge-ok' : 'eht-badge-lock'}`}>
                  {user.isActive ? 'Đang hoạt động' : 'Bị khóa'}
                </span>
              </div>
              <div className="admin-permission-totals">
                <strong>{allowedCount}</strong><span>quyền hiệu lực</span>
                <strong>{values.size}</strong><span>tùy chỉnh riêng</span>
              </div>
            </section>

            {feedback && <div className={feedback.error ? 'auth-error' : 'auth-success'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</div>}
            {!canEdit && <p className="st-panel">Tài khoản này dùng quyền mặc định của vai trò. Quyền vận hành chỉ dành cho tài khoản nội bộ.</p>}

            <div className="st-panel admin-permission-tools">
              <label className="admin-search-field">
                <FiSearch aria-hidden="true" />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Tìm quyền" placeholder="Tìm tên hoặc mã quyền" />
              </label>
              <label className="admin-custom-filter"><input type="checkbox" checked={customOnly} onChange={(event) => setCustomOnly(event.target.checked)} /> Chỉ quyền tùy chỉnh</label>
            </div>

            {canEdit && (
              <div className="st-panel admin-permission-footer">
                <span aria-live="polite">{changed ? 'Có thay đổi chưa lưu' : 'Đã đồng bộ'}</span>
                <div className="admin-inline-actions">
                  <button type="button" className="eht-btn" disabled={!values.size || saving} onClick={() => {
                    setDraft({ values: new Map(), previous: draft?.previous ?? overrides });
                    setHasDraft(saved.size > 0);
                  }}>Về mặc định</button>
                  <button type="button" className="eht-btn" disabled={!draft || saving} onClick={() => { setDraft(null); setHasDraft(false); setFeedback(null); }}>Hoàn tác</button>
                  <button type="button" className="eht-btn eht-btn-primary" disabled={!changed || saving || state.status === 'loading'} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu quyền'}</button>
                </div>
              </div>
            )}

            <div className="admin-permission-groups">
              {filtered.length === 0 && <p className="st-panel">Không tìm thấy quyền phù hợp.</p>}
              {filtered.map((group) => (
                <section key={group.id} className="st-panel admin-user-permission-group">
                  <div className="admin-card-heading"><h3>{group.name}</h3><span>{group.permissions.length} quyền</span></div>
                  {group.permissions.map((permission) => {
                    const allowed = values.get(permission.id) ?? permission.inherited;
                    const value = values.has(permission.id) ? (values.get(permission.id) ? 'allow' : 'deny') : 'default';
                    return (
                      <div className="admin-user-permission-row" key={permission.id}>
                        <div>
                          <strong>{permission.name}</strong>
                          <small>{permission.restriction || `Mặc định: ${permission.inherited ? 'Cho phép' : 'Không cấp'}`}</small>
                        </div>
                        <span className={`eht-badge ${permission.applicable && allowed ? 'eht-badge-ok' : ''}`}>
                          {!permission.applicable ? 'Ngoài vai trò' : permission.legacy ? 'Theo cơ chế hiện tại' : allowed ? 'Có quyền' : 'Không có quyền'}
                        </span>
                        {!permission.restriction && (
                          <select aria-label={permission.name} className="form-control" value={value} disabled={saving || state.status === 'loading'} onChange={(event) => change(permission.id, event.target.value)}>
                            <option value="default">Theo vai trò</option>
                            <option value="allow">Cấp riêng</option>
                            <option value="deny">Chặn riêng</option>
                          </select>
                        )}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>

          </div>
        );
      }}
    </AsyncSection>
  );
}

function UserPermissionsPage() {
  const searchParams = useSearchParams();
  const requestedId = Number(searchParams.get('userId'));
  const [selectedId, setSelectedId] = useState(Number.isInteger(requestedId) && requestedId > 0 ? requestedId : null);
  const [hasDraft, setHasDraft] = useState(false);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [page, setPage] = useState(1);
  const editor = useRef(null);
  const users = useApi('/admin/users', { ...(search.trim() ? { search: search.trim() } : {}), role, page, limit: 8 });

  useEffect(() => {
    if (selectedId && window.matchMedia('(max-width: 820px)').matches) {
      editor.current?.scrollIntoView({ block: 'start' });
    }
  }, [selectedId]);

  function selectUser(id) {
    if (id === selectedId) return;
    if (hasDraft && !window.confirm('Bỏ các thay đổi chưa lưu của tài khoản đang chọn?')) return;
    setHasDraft(false);
    setSelectedId(id);
  }

  return (
    <div>
      <header className="eht-section-head">
        <div>
          <h1 className="eht-page-title">Phân quyền người dùng</h1>
          <p className="eht-page-sub">Chọn một tài khoản để xem quyền mặc định và chỉnh quyền riêng.</p>
        </div>
      </header>
      <div className="admin-user-permission-layout">
        <section className="st-panel admin-permission-user-list">
          <div className="admin-card-heading"><h3><FiUser aria-hidden="true" /> Người dùng</h3></div>
          <label className="admin-search-field">
            <FiSearch aria-hidden="true" />
            <input aria-label="Tìm người dùng" type="search" placeholder="Tên, email hoặc điện thoại" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </label>
          <select className="form-control" aria-label="Lọc theo vai trò" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
            {roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <AsyncSection state={users} isEmpty={(data) => !data.items.length} emptyText="Không tìm thấy tài khoản." minHeight={120}>
            {({ items, pagination }) => (
              <>
                <ul className="eht-role-list">
                  {items.map((user) => (
                    <li key={user.id}>
                      <button type="button" className="eht-role-choice" aria-pressed={selectedId === user.id} onClick={() => selectUser(user.id)}>
                        <strong>{user.fullName}</strong><small>{user.email}</small><small>{user.roleName}{user.isActive ? '' : ' · Bị khóa'}</small>
                      </button>
                    </li>
                  ))}
                </ul>
                <nav className="admin-permission-pagination" aria-label="Phân trang danh sách">
                  <button className="eht-icon-btn" type="button" aria-label="Trang trước" disabled={page <= 1} onClick={() => setPage(page - 1)}><FiChevronLeft aria-hidden="true" /></button>
                  <span>Trang {pagination.page} / {pagination.totalPages}</span>
                  <button className="eht-icon-btn" type="button" aria-label="Trang sau" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}><FiChevronRight aria-hidden="true" /></button>
                </nav>
              </>
            )}
          </AsyncSection>
        </section>
        {selectedId ? <div ref={editor} className="admin-permission-editor-anchor"><PermissionsEditor key={selectedId} userId={selectedId} setHasDraft={setHasDraft} /></div> : (
          <div className="st-panel admin-permission-placeholder"><FiShield aria-hidden="true" /><h2>Chọn một tài khoản</h2><p>Quyền và trạng thái của tài khoản được chọn sẽ hiển thị ở đây.</p></div>
        )}
      </div>
    </div>
  );
}

export default function AdminRolesPage() {
  return <Suspense fallback={<p>Đang tải phân quyền…</p>}><UserPermissionsPage /></Suspense>;
}
