'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, apiPost } from '@/lib/api';
import ShellTopBar from '../_components/ShellTopBar';
import AccountChangeRequests from '../_components/AccountChangeRequests';
import Avatar from './avatar';
import './avatar.css';

export default function AccountProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [editProfile, setEditProfile] = useState(false);
  const [editPass, setEditPass] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [passSaving, setPassSaving] = useState(false);

  useEffect(() => {
    const refreshUser = () => apiFetch('/auth/me')
      .then((d) => {
        setUser(d);
        setLoadError('');
      })
      .catch((error) => setLoadError(error.message));
    refreshUser();
    window.addEventListener('focus', refreshUser);
    return () => window.removeEventListener('focus', refreshUser);
  }, []);

  async function handleUpdateProfile(e) {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setProfileSaving(true);
    try {
      const updated = await apiFetch('/account-change-requests/profile', {
        method: 'PATCH',
        body: { fullName: fullName.trim(), phone: phone.trim() || undefined },
      });
      setUser((prev) => ({ ...prev, ...updated }));
      setProfileMsg('Cập nhật thông tin thành công!');
      setEditProfile(false);
    } catch (err) {
      setProfileErr(err.message);
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    if (newPassword !== confirmPassword) {
      setPassErr('Mật khẩu mới không trùng khớp');
      return;
    }
    setPassSaving(true);
    try {
      const res = await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword, confirmPassword },
      });
      setPassMsg(res.message || 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      try {
        await apiPost('/auth/logout');
      } catch { /* ignore */ }
      setTimeout(() => router.push('/login'), 1200);
    } catch (err) {
      setPassErr(err.message);
      setPassSaving(false);
    }
  }

  return (
    <>
      <ShellTopBar
        title="Hồ sơ của tôi"
        subtitle="Quản lý thông tin cá nhân và mật khẩu"
        user={user}
      />
      <div className="eht-content">
        {loadError && <p className="auth-error" role="alert">{loadError}</p>}
        {!user ? <div className="eht-card" aria-busy={!loadError}>{loadError ? 'Tải lại trang để thử lại.' : 'Đang tải hồ sơ…'}</div> : <>
        {/* Thông tin cá nhân */}
        <section className="eht-card">
          <div className="eht-card-head">
            <div>
              <h2 className="eht-card-title">Thông tin cá nhân</h2>
              <p className="eht-card-desc">Xem và cập nhật thông tin tài khoản</p>
            </div>
            {!editProfile && <button
              type="button"
              className="eht-btn eht-btn-sm"
              onClick={() => {
                setFullName(user.fullName || '');
                setPhone(user.phone || '');
                setEditProfile(true);
              }}
            >
              Chỉnh sửa
            </button>}
          </div>

          {profileMsg && <div className="auth-success" style={{ marginBottom: 12 }}>{profileMsg}</div>}
          {profileErr && <div className="auth-error" style={{ marginBottom: 12 }}>{profileErr}</div>}

          {!editProfile ? (
            <div className="eht-field-grid">
              <div>
                <p className="eht-field-label">Họ và tên</p>
                <p className="eht-field-value">{user?.fullName || '—'}</p>
              </div>
              <div>
                <p className="eht-field-label">Email</p>
                <p className="eht-field-value">{user?.email || '—'}</p>
              </div>
              <div>
                <p className="eht-field-label">Số điện thoại</p>
                <p className="eht-field-value">{user?.phone || 'Chưa cập nhật'}</p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleUpdateProfile} className="eht-field-grid">
              <div className="form-group">
                <label htmlFor="profile-name">Họ và tên</label>
                <input id="profile-name" autoComplete="name" className="form-control" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div className="form-group">
                <label htmlFor="profile-phone">Số điện thoại</label>
                <input id="profile-phone" type="tel" autoComplete="tel" className="form-control" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="form-group">
                <label htmlFor="profile-email">Email</label>
                <input id="profile-email" className="form-control" value={user?.email || ''} readOnly />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <button type="button" className="eht-btn" disabled={profileSaving} onClick={() => setEditProfile(false)}>Hủy</button>
                <button type="submit" className="eht-btn eht-btn-primary" disabled={profileSaving}>{profileSaving ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
              </div>
            </form>
          )}
        </section>

        <section className="eht-card">
          <div className="eht-card-head">
            <div>
              <h2 className="eht-card-title">Ảnh đại diện</h2>
              <p className="eht-card-desc">Chọn ảnh để hiển thị trên tài khoản của bạn</p>
            </div>
          </div>
          <Avatar avatar={user?.avatar} onUpdated={(avatar) => {
            setUser((current) => current ? { ...current, avatar } : current);
            router.refresh();
          }} />
        </section>

        {user?.role === 'CUSTOMER' && <AccountChangeRequests key={user.id} currentUser={user} />}

        {/* Đổi mật khẩu */}
        <section className="eht-card">
          <div className="eht-card-head">
            <div>
              <h2 className="eht-card-title">Đổi mật khẩu</h2>
              <p className="eht-card-desc">Giữ an toàn cho tài khoản của bạn</p>
            </div>
            {!editPass && <button type="button" className="eht-btn eht-btn-sm" onClick={() => setEditPass(true)}>Đổi mật khẩu</button>}
          </div>

          {passMsg && <div className="auth-success" style={{ marginBottom: 12 }}>{passMsg}</div>}
          {passErr && <div className="auth-error" style={{ marginBottom: 12 }}>{passErr}</div>}

          {!editPass ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <p className="eht-field-label">Mật khẩu</p>
                <p className="eht-field-value">••••••••</p>
                <p className="eht-card-desc" style={{ marginTop: 6 }}>
                  Nhấn chỉnh sửa để đặt mật khẩu mới (tối thiểu 8 ký tự, có hoa, thường, số).
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
              <div className="form-group">
                <label htmlFor="profile-current-password">Mật khẩu hiện tại</label>
                <input id="profile-current-password" autoComplete="current-password" type="password" className="form-control" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </div>
              <div className="form-group">
                <label htmlFor="profile-new-password">Mật khẩu mới</label>
                <input id="profile-new-password" autoComplete="new-password" type="password" className="form-control" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} placeholder="Tối thiểu 8 ký tự, có chữ hoa, chữ thường và số" />
              </div>
              <div className="form-group">
                <label htmlFor="profile-confirm-password">Xác nhận mật khẩu mới</label>
                <input id="profile-confirm-password" autoComplete="new-password" type="password" className="form-control" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="eht-btn" disabled={passSaving} onClick={() => {
                  setEditPass(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPassErr('');
                }}>Hủy</button>
                <button type="submit" className="eht-btn eht-btn-primary" disabled={passSaving}>{passSaving ? 'Đang lưu…' : 'Lưu mật khẩu'}</button>
              </div>
            </form>
          )}
        </section>
        </>}
      </div>
    </>
  );
}
