# Panel administratora (#admin) — notatka do decyzji

Status: **sama analiza, nic nie zostało zmienione w kodzie.** Stan na 2026-12-16.

## Jak jest dziś

- `#admin` to jedna podstrona `index.html`. Bez zalogowania pokazuje tylko ekran „Sign in with Google”.
- Logowanie: Google przez Supabase Auth (PKCE). Konto Google musi być na liście `invites` albo `admins`; inaczej trigger `only_invited_signups` na `auth.users` odrzuca pierwsze logowanie.
- Po zalogowaniu **każdy zaproszony malarz** widzi w `#admin`: historię swoich wycen, profil firmy, ceny i dodatki. Sekcja „Painters with access” (zaproszenia) jest pokazywana tylko, gdy zapytanie do `admins` zwraca wiersz.
- Prawdziwa ochrona jest w bazie, nie w UI: polityka RLS `admins_manage_invites` pozwala zarządzać `invites` tylko osobom z tabeli `admins`; `quotes` i `profiles` są dostępne tylko właścicielowi (`user_id = auth.uid()`). Ukrycie sekcji w interfejsie to wyłącznie wygoda.
- Pierwszego admina dodaje się ręcznie SQL-em (`insert into admins`).

Ważne: nazwa „Admin panel” jest myląca. To w praktyce **panel konta malarza** (historia, logo, cenniki), a zarządzanie zaproszeniami to jedna sekcja w środku. Część decyzji poniżej wynika właśnie z tego pomieszania dwóch ról.

## Warianty

### A. Zostawić jak jest (Google + zaproszenie), tylko zmienić nazwę/UX
- Zmiana: nazwa zakładki „Admin panel” → „My account”, a zarządzanie zaproszeniami w osobnej sekcji widocznej tylko dla `admins` (już tak działa).
- Plusy: zero ryzyka, zero nowego kodu logowania, brak haseł do przechowywania.
- Minusy: każdy malarz musi mieć konto Google; właściciel bez konta Google nie wejdzie.
- Ryzyka: bez zmian. Koszt: ~15 min (etykiety + tekst).

### B. Osobny „kanał admina”: odrębna strona/ścieżka tylko do zaproszeń (np. `/admin.html`)
- Zaproszenia i ewentualna lista użytkowników przeniesione z panelu malarza na osobną stronę, ładowaną tylko dla `admins`.
- Plusy: zwykły malarz nie dostaje w ogóle kodu UI administratora; czytelny podział ról; łatwiej dodać później funkcje admina (blokada konta, statystyki).
- Minusy: druga strona do utrzymania; to nadal tylko kosmetyka bezpieczeństwa (granicą jest RLS), a kod jest publiczny w repo i tak.
- Ryzyka: fałszywe poczucie bezpieczeństwa, jeśli ktoś uzna, że „ukryte = chronione”. Koszt: ~1–2 h.

### C. Zarządzanie zaproszeniami wyłącznie z panelu Supabase (Table Editor / SQL), bez UI w aplikacji
- Zaproszenie = dodanie wiersza w `invites` w dashboardzie Supabase. Z aplikacji znika formularz.
- Plusy: najmniejsza powierzchnia ataku (żadnej ścieżki admina w aplikacji, polityka `admins_manage_invites` może zniknąć); dashboard ma własne 2FA; mniej kodu.
- Minusy: wymaga wejścia do Supabase przy każdym zaproszeniu (mało wygodne, jeśli zaproszeń jest dużo); trzeba pamiętać o małych literach w e-mailu (`check (email = lower(email))`).
- Ryzyka: pomyłka przy ręcznej edycji (literówka w e-mailu). Koszt: ~30 min (usunąć UI + politykę, opisać w README).
- Dla skali „kilku malarzy” to wariant z najlepszym stosunkiem bezpieczeństwa do kosztu.

### D. Magic link (e-mail) zamiast / obok Google
- Supabase Auth obsługuje logowanie linkiem na e-mail; trigger zaproszeń działa tak samo (sprawdza e-mail).
- Plusy: malarz bez konta Google też wejdzie; brak haseł.
- Minusy: trzeba skonfigurować wysyłkę e-mail (domyślny serwer Supabase ma twardy limit wiadomości na godzinę, do produkcji potrzebny własny SMTP); linki trafiają do spamu; link w skrzynce = dostęp do konta.
- Ryzyka: przejęcie skrzynki = przejęcie konta; podatność na „wyścig” przy skanerach linków w pocztach firmowych (jednorazowy link zużyty przez skaner). Koszt: ~1–2 h + SMTP.

### E. Hasło (e-mail + hasło) dla admina
- Plusy: działa bez Google i bez poczty przy każdym logowaniu.
- Minusy: hasła, reset hasła, polityka haseł; Supabase może wymagać potwierdzenia e-mail; to najsłabsza opcja, jeśli bez MFA.
- Ryzyka: słabe/ponownie użyte hasła, brute force (Supabase ma rate limiting, ale to nadal gorsze niż OAuth). Wymagałoby włączenia MFA (TOTP). Koszt: ~2–4 h z MFA.
- Nie polecam jako zamiennika, ewentualnie tylko jako konto awaryjne właściciela.

### F. „Publiczna wersja bez konta” (kalkulator jest już publiczny)
- Dziś kalkulator działa bez logowania, a dane żyją w `localStorage`. Można to rozwinąć: np. wycena zapisywana do linku/pliku (eksport JSON) zamiast do konta.
- Plusy: zero logowania, zero kosztów backendu.
- Minusy: brak synchronizacji między urządzeniami i brak historii po wyczyszczeniu przeglądarki; nie rozwiązuje zarządzania zaproszeniami (to inny problem).
- Ryzyka: utrata danych użytkownika. Koszt: ~2 h na eksport/import. To uzupełnienie, nie zastępstwo panelu.

### G. Ograniczyć panel do roli „admin” i ukryć go przed zwykłymi malarzami
- Dwie role: `admin` (zaproszenia + ewentualnie podgląd) i `painter` (tylko własne konto). Zakładka „Admin” w ogóle się nie renderuje dla malarza; funkcje malarza przenoszą się do „My account”.
- To de facto wariant B + A. RLS już dziś wymusza rolę po stronie bazy, więc zmiana jest głównie interfejsowa.
- Uwaga: **admin nie powinien czytać cudzych wycen**. Dziś polityki tego nie pozwalają i tak powinno zostać; jeśli kiedyś ma być „podgląd wszystkich wycen”, to osobna decyzja o prywatności klientów malarzy (dane osobowe klientów: imię, adres).

## Zestawienie

| Wariant | Koszt wdrożenia | Bezpieczeństwo | Wygoda |
|---|---|---|---|
| A. Zostawić + zmienić nazwy | ~15 min | bez zmian (dobre) | dobra |
| B/G. Osobna strona/role w UI | 1–2 h | bez zmian (granicą jest RLS) | dobra |
| C. Zaproszenia tylko w Supabase | ~30 min | najlepsze | niższa przy wielu zaproszeniach |
| D. Magic link | 1–2 h + SMTP | dobre, zależne od poczty | dobra |
| E. Hasło + MFA | 2–4 h | średnie | średnia |
| F. Tryb bez konta (eksport) | ~2 h | n/d | uzupełnienie |

## Ryzyka wspólne dla wszystkich wariantów

1. **UI nie jest zabezpieczeniem.** Cały kod aplikacji jest publiczny (repo publiczne, `anon key` w `config.js` jest jawny z założenia). Jedyną granicą są polityki RLS i trigger zaproszeń w `schema.sql`; każda zmiana ról musi być zrobiona tam.
2. **Pierwszy admin** jest dodawany ręcznie SQL-em — to dobre; nie dodawać ścieżki „zostań adminem” w aplikacji.
3. **Usunięcie zaproszenia nie wylogowuje od razu** aktywnej sesji w całości, ale RLS (`is_invited()`) natychmiast odcina dostęp do danych; token wygasa zgodnie z ustawieniami Supabase.
4. **Odzyskiwanie dostępu:** jeśli jedyny admin straci konto Google, wejście jest tylko przez Supabase dashboard (stąd wariant C jako „plan B” warto mieć opisany).

## Rekomendacja

1. **Teraz (≈45 min):** wariant **A + C**: zmienić nazwę zakładki na „My account”, pozostawić logowanie Google i zaproszenia, a w README opisać dodawanie zaproszeń również z dashboardu Supabase (plan B). Bez nowych sposobów logowania.
2. **Później, jeśli malarzy będzie kilkunastu lub ktoś nie ma Google:** dodać **magic link (D)** z własnym SMTP.
3. **Nie robić** wariantu E (hasła) ani „publicznego panelu bez konta”.
4. Role (G) rozważyć dopiero, gdy pojawi się druga funkcja admina poza zaproszeniami.

Decyzja należy do właściciela: do rozstrzygnięcia jest przede wszystkim, czy zaproszenia mają być wygodne z poziomu aplikacji (zostaje UI), czy maksymalnie bezpieczne (tylko dashboard Supabase).
