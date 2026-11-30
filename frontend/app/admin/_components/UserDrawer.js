'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FiClock, FiLock, FiUnlock, FiX } from 'react-icons/fi';
import { useApi } from '../_lib/useApi';
import AsyncSection from './AsyncSection';
import { apiPatch } from '@/lib/api';

const DEFAULT_REASON = 'Quyết định của Quản trị viên';

export default function UserDrawer({ userId, ownAccount, canChangeStatus, canManagePermissions, onClose, onRefresh }) {
  const userDetailState = useApi(userId ? `/admin/users/${userId}` : null);
  const [locking, setLocking] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState(DEFAULT_REASON);

  const drawer = useRef(null);
  useEffect(() => {
    const dialog = drawer.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [userId]);

  if (!userId) return null;

  function closeDrawer() {
    drawer.current?.close();
    onClose();
  }

  function openConfirm() {
    setActionError('');
    setReason(DEFAULT_REASON);
    setConfirming(true);
  }

  function cancelConfirm() {
    setConfirming(false);
    setActionError('');
  }

  async function handleConfirmToggle(e, currentActive) {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setActionError('Lý do khóa hoặc mở khóa phải có ít nhất 3 ký tự.');
      return;
    }

    const nextStatus = !currentActive;
    setLocking(true);
    setActionError('');
    try {
      await apiPatch(`/admin/users/${userId}/status`, {
        isActive: nextStatus,
        reason: trimmedReason,
      });
      setConfirming(false);
      userDetailState.reload();
      onRefresh?.();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setLocking(false);
    }
  }

  return (
    <dialog
      ref={drawer}
      className="admin-user-drawer"
      aria-labelledby="admin-user-drawer-title"
      onCancel={(event) => { event.preventDefault(); closeDrawer(); }}
      onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}
    >
      <div className="admin-drawer-frame">
        <header className="admin-drawer-header">
          <h2 id="admin-user-drawer-title">Chi tiết người dùng</h2>
          <button type="button" className="eht-icon-btn" aria-label="Đóng chi tiết" onClick={closeDrawer}>
            <FiX aria-hidden="true" />
          </button>
        </header>
        <div className="admin-drawer-body">
          <AsyncSection state={userDetailState} minHeight={300}>
            {(user) => {
              const initials = user.fullName?.trim().split(/\s+/).slice(-2).map((word) => word[0]).join('') || 'TK';
              const StatusIcon = user.isActive ? FiLock : FiUnlock;
              return (
                <>
                  <section className="admin-drawer-card">
                    <div className="admin-user-summary">
                      <span className="admin-initials admin-initials-large" aria-hidden="true">{initials}</span>
                      <div>
                        <h3>{user.fullName}</h3>
                        <p>{user.roleName} · {user.userCode}</p>
                      </div>
                      <span className={`adm-badge ${user.isActive ? 'adm-badge-active' : 'adm-badge-locked'}`}>
                        {user.isActive ? 'Đang hoạt động' : 'Bị khóa'}
                      </span>
                    </div>
                    <dl className="admin-user-facts">
                      <div><dt>Email</dt><dd>{user.email}</dd></div>
                      <div><dt>Điện thoại</dt><dd>{user.phone || 'Chưa cập nhật'}</dd></div>
                      <div><dt>Tổng đơn hàng</dt><dd>{user.totalOrders ?? '—'}</dd></div>
                    </dl>
                    {canManagePermissions && (
                      <Link className="eht-btn eht-btn-sm admin-drawer-permissions" href={`/admin/roles?userId=${user.id}`} onClick={closeDrawer}>
                        Chỉnh quyền tài khoản
                      </Link>
                    )}
                  </section>

                  <section className="admin-drawer-card">
                    <div className="admin-card-heading">
                      <h3><StatusIcon aria-hidden="true" /> Trạng thái tài khoản</h3>
                    </div>
                    {actionError && <div className="auth-error" role="alert">{actionError}</div>}
                    {!canChangeStatus || ownAccount ? (
                      <p className="admin-empty-copy">{ownAccount ? 'Bạn đang sử dụng tài khoản này.' : 'Bạn không có quyền đổi trạng thái tài khoản.'}</p>
                    ) : !confirming ? (
                      <button type="button" className={`eht-btn ${user.isActive ? 'admin-danger-button' : 'eht-btn-primary'}`} onClick={openConfirm}>
                        {user.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                      </button>
                    ) : (
                      <form className="admin-status-form" onSubmit={(event) => handleConfirmToggle(event, user.isActive)}>
                        <label htmlFor="adm-lock-reason">{user.isActive ? 'Lý do khóa' : 'Lý do mở khóa'}</label>
                        <input id="adm-lock-reason" className="form-control" value={reason} onChange={(event) => setReason(event.target.value)} disabled={locking} autoFocus />
                        <div className="admin-inline-actions">
                          <button type="button" className="eht-btn" disabled={locking} onClick={cancelConfirm}>Hủy</button>
                          <button type="submit" className={`eht-btn ${user.isActive ? 'admin-danger-button' : 'eht-btn-primary'}`} disabled={locking}>
                            {locking ? 'Đang xử lý…' : user.isActive ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
                          </button>
                        </div>
                      </form>
                    )}
                  </section>

                  <section className="admin-drawer-card">
                    <div className="admin-card-heading">
                      <h3><FiClock aria-hidden="true" /> Lịch sử đăng nhập</h3>
                      <span>{user.loginHistory.length} lượt gần đây</span>
                    </div>
                    {user.loginHistory.length === 0 ? (
                      <p className="admin-empty-copy">Chưa có lượt đăng nhập nào.</p>
                    ) : (
                      <ul className="admin-login-history">
                        {user.loginHistory.map((entry) => (
                          <li key={entry.id}>
                            <div>
                              <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('vi-VN')}</time>
                              <span className={`adm-badge ${entry.success ? 'adm-badge-active' : 'adm-badge-locked'}`}>
                                {entry.success ? 'Thành công' : 'Thất bại'}
                              </span>
                            </div>
                            <p>IP {entry.ip || 'không rõ'}</p>
                            {entry.userAgent && (
                              <details className="admin-login-client">
                                <summary>Thông tin trình duyệt</summary>
                                <small>{entry.userAgent}</small>
                              </details>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              );
            }}
          </AsyncSection>
        </div>
      </div>
    </dialog>
  );
}
