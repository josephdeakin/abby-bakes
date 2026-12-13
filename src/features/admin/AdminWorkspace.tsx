import type { PropsWithChildren } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Button } from '@astryxdesign/core/Button';
import { SideNav, SideNavItem } from '@astryxdesign/core/SideNav';
import { TopNav } from '@astryxdesign/core/TopNav';
import {
  ChefHat,
  House,
  Package,
  ShoppingBag,
  Truck,
  Settings,
  UserRound,
} from 'lucide-react';
import AdminTheme from './AdminTheme';

const destinations = [
  { label: 'Home', href: '/admin/', icon: House },
  { label: 'Catalogue', href: '/admin/catalogue/', icon: Package },
  { label: 'Orders', href: '/admin/orders/', icon: ShoppingBag },
  { label: 'Production', href: '/admin/production/', icon: ChefHat },
  { label: 'Fulfilment', href: '/admin/fulfilment/', icon: Truck },
  { label: 'Business settings', href: '/admin/settings/', icon: Settings },
  { label: 'Account', href: '/admin/account/', icon: UserRound },
];

export default function AdminWorkspace({
  currentRoute,
  children,
}: PropsWithChildren<{ currentRoute: string }>) {
  const activeRoute = currentRoute.replace(/\/$/, '');
  return (
    <AdminTheme>
      <AppShell
        className="admin-shell"
        contentPadding={6}
        height="auto"
        variant="section"
        topNav={
          <TopNav
            label="Admin header"
            heading={<p className="admin-wordmark">Abby Bakes.</p>}
            endContent={
              <form action="/admin/sign-out/" method="post">
                <Button
                  label="Sign out"
                  size="lg"
                  variant="secondary"
                  type="submit"
                />
              </form>
            }
          />
        }
        sideNav={
          <SideNav aria-label="Admin navigation">
            {destinations.map(({ label, href, icon: Icon }) => (
              <SideNavItem
                key={href}
                label={label}
                href={href}
                isSelected={
                  href.slice(0, -1) === activeRoute ||
                  (href !== '/admin/' && activeRoute.startsWith(href))
                }
                icon={<Icon aria-hidden="true" />}
                size="lg"
              />
            ))}
          </SideNav>
        }
      >
        {children}
      </AppShell>
    </AdminTheme>
  );
}
