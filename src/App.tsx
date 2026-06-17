/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { User } from './types';
import Dashboard from './components/Dashboard';
import { Building2, UserCircle2 } from 'lucide-react';

export default function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/users')
      .then((res) => res.json())
      .then((data) => {
        setUsers(data);
        const savedUserId = localStorage.getItem('currentUserId');
        if (savedUserId) {
          const savedUser = data.find((u: User) => u.id === Number(savedUserId));
          if (savedUser) {
            setCurrentUser(savedUser);
            setLoading(false);
            return;
          }
        }
        if (data.length > 0) {
          setCurrentUser(data[0]);
        }
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-stone-100">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-stone-900"></div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-stone-100 font-sans text-stone-900 overflow-hidden">
      {/* Compact Native Desktop App Header */}
      <nav className="h-12 bg-stone-50 text-stone-900 border-b border-stone-200/80 flex items-center justify-between px-4 shrink-0 select-none">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-stone-800" />
          <span className="font-bold text-sm tracking-tight">KEO/EO Flyt</span>
          <span className="text-xs bg-stone-200/70 border border-stone-300 px-1.5 py-0.2 rounded font-bold text-stone-600">Desktop Mode</span>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-stone-500">
            <UserCircle2 className="h-4 w-4" />
            <span>Aktør:</span>
          </div>
          <select
            className="block w-48 rounded border border-stone-300 py-0.5 pl-2 pr-8 text-xs font-semibold text-stone-900 bg-white hover:bg-stone-50 focus:ring-1 focus:ring-stone-400 focus:outline-none"
            value={currentUser?.id || ''}
            onChange={(e) => {
              const user = users.find((u) => u.id === Number(e.target.value));
              if (user) {
                setCurrentUser(user);
                localStorage.setItem('currentUserId', String(user.id));
              }
            }}
          >
            {users.map((user) => (
              <option key={user.id} value={user.id} className="bg-white text-stone-900 text-xs">
                {user.name} ({user.role}{user.disciplines ? ` - ${user.disciplines.join(', ')}` : ''})
              </option>
            ))}
          </select>
        </div>
      </nav>

      {/* Main app pane (full bleed) */}
      <main className="flex-1 w-full overflow-hidden">
        {currentUser && <Dashboard currentUser={currentUser} users={users} />}
      </main>
    </div>
  );
}
