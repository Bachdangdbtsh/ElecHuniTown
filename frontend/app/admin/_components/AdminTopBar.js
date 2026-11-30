'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FiChevronDown, FiLogOut, FiUser } from 'react-icons/fi';
import { useRouter } from 'next/navigation';
import { apiPost } from '@/lib/api';
import Avatar from '@/app/(common)/Avatar';
import BellIcon from '@/app/(common)/BellIcon';

function initials(name) {
  return (name || 'AD')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export default function AdminTopBar({ user }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  async function logout() {
    try {
      await apiPost('/auth/logout');
    } finally {
      router.push('/login');
    }
  }

  return (
    <header className="eht-top">
      <div className="eht-top-left">
        <p className="eht-workspace-label">Quản trị hệ thống</p>
      </div>
      <div className="eht-top-right">
        <BellIcon user={user} />
        <div ref={ref} style={{ position: 'relative' }}>
          <button type="button" className="eht-user-chip" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <Avatar src={user?.avatar} alt="" size={40} fallback={initials(user?.fullName)} className="eht-avatar" />
            <span>
              <span className="eht-user-name">{user?.fullName || "Quản trị viên"}</span>
              <span className="eht-user-label">Quản trị viên</span>
            </span>
            <FiChevronDown aria-hidden="true" />
          </button>
          {open && (
            <div className="eht-dropdown">
              <p style={{ margin: '4px 12px 8px', fontSize: 12, color: '#64748b' }}>{user?.fullName}</p>
              <Link href="/account/profile" onClick={() => setOpen(false)}>
                <FiUser aria-hidden="true" /> Hồ sơ
              </Link>
              <button type="button" className="danger" onClick={logout}>
                <FiLogOut aria-hidden="true" /> Đăng xuất
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
