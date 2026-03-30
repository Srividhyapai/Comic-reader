import { useEffect, useState } from 'react';
import { Library } from './components/Library';
import { cn } from './lib/utils';

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');

  useEffect(() => {
    localStorage.setItem('theme', theme);
    // Apply theme class to document element so body and other elements pick it up
    document.documentElement.classList.remove('light', 'dark', 'gray', 'oled');
    document.documentElement.classList.add(theme);
  }, [theme]);

  return (
    <div className={cn("min-h-screen bg-background text-foreground transition-colors duration-300", theme)}>
      <Library onThemeChange={setTheme} currentTheme={theme} />
    </div>
  );
}
