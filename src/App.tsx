import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { I18nProvider } from './contexts/I18nContext';
import { DataProvider } from './contexts/DataContext';
import { AppShell } from './components/layout/AppShell';
import { OverviewPage } from './pages/OverviewPage';
import { LiveMapPage } from './pages/LiveMapPage';
import { ValidationPage } from './pages/ValidationPage';
import { SciencePage } from './pages/SciencePage';

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <DataProvider>
          <BrowserRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/map" element={<LiveMapPage />} />
                <Route path="/validation" element={<ValidationPage />} />
                <Route path="/science" element={<SciencePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </BrowserRouter>
        </DataProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
