import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { useThemeLogo } from '../hooks/useThemeLogo'
import { CONTACT } from '../constants/contact'

const LAST_UPDATED_PL = '1 stycznia 2027'
const LAST_UPDATED_EN = '1 January 2027'

export function PrivacyPolicyPage() {
  const { i18n } = useTranslation()
  const logo = useThemeLogo()
  const { hash } = useLocation()
  const isPl = i18n.language.startsWith('pl')

  // The training-calendar consent screen links straight at #kalendarz-treningowy: someone
  // about to tick a consent box must land on the paragraph describing what they consent to,
  // not on the top of a long page. React Router does not scroll to hashes on its own.
  //
  // Deferred by two frames on purpose: on a fresh load the Navbar nudges the window to
  // (0,1) and back to (0,0) across two rAFs (sticky-position workaround), which cancels a
  // smooth scroll started earlier. Ours must be the last scroll of the mount.
  useEffect(() => {
    if (!hash) return
    // Both language variants render the same ids, but only after this render commits
    const id = hash.slice(1)
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [hash, isPl])

  if (!isPl) return <PrivacyPolicyEn logo={logo} />
  return <PrivacyPolicyPl logo={logo} />
}

function PrivacyPolicyPl({ logo }: { logo: string }) {
  return (
    <div className="min-h-screen bg-surface-950">
      {/* Hero */}
      <div className="relative overflow-hidden bg-gradient-to-b from-surface-900 to-surface-950 border-b border-surface-800">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-primary-700 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-4 py-16 sm:py-24 text-center">
          <img
            src={logo}
            alt={CONTACT.clubName}
            className="h-20 sm:h-24 mx-auto mb-6 drop-shadow-lg"
          />
          <h1 className="text-3xl sm:text-4xl font-bold text-surface-100 mb-3">
            Polityka prywatności
          </h1>
          <p className="text-surface-400 text-lg max-w-xl mx-auto">
            Transparentność i bezpieczeństwo Twoich danych to dla mnie priorytet.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-4 py-12 sm:py-16 space-y-6">

        {/* Intro */}
        <div className="bg-surface-900 border border-surface-800 rounded-2xl p-6 sm:p-8">
          <p className="text-surface-300 leading-relaxed">
            Bardzo dbam o Twoje dane osobowe i zawsze będę dokładał wszelkich starań, aby należycie je chronić.
            Niniejsza polityka prywatności wyjaśnia, jakie dane zbieram, w jakim celu i na jakiej podstawie prawnej,
            jak długo je przechowuję oraz jakie prawa Ci przysługują. Napisana jest w sposób prosty i zrozumiały —
            bez zbędnego żargonu prawniczego.
          </p>
          <p className="text-surface-300 leading-relaxed mt-4">
            Ta Polityka ma charakter informacyjny. Korzystając z konta, potwierdzasz, że znasz zasady przetwarzania
            Twoich danych. Dane konta przetwarzam na podstawie umowy (art. 6 ust. 1 lit. b RODO), a zgody — na
            newsletter oraz na dane kalendarza treningowego — są dobrowolne i możesz je w każdej chwili wycofać.
            Jeśli trener wyznaczył Cię jako podopiecznego, zacznij od sekcji 4: opisuje ona dane, które zbiera
            kalendarz treningowy, i zgodę, o którą proszę przed jego pierwszym otwarciem.
          </p>
          <p className="text-surface-500 text-sm mt-4">
            Ostatnia aktualizacja: {LAST_UPDATED_PL}
          </p>
        </div>

        {/* 1. Data controller */}
        <Section title="1. Administrator danych osobowych">
          <p className="text-surface-300 leading-relaxed">
            Administratorem Twoich danych osobowych jest:
          </p>
          <div className="mt-4 bg-surface-800/50 rounded-xl p-4 space-y-1 text-surface-300 text-sm">
            <p className="font-semibold text-surface-200">Next Step Pro Mateusz Nawratek</p>
            <p>ul. Dworcowa 41, 44-190 Knurów</p>
            <p>NIP: 9691485543</p>
            <p>
              E-mail:{' '}
              <a href="mailto:mateusz.nawratek@outlook.com" className="text-primary-400 hover:text-primary-300 transition-colors">
                mateusz.nawratek@outlook.com
              </a>
            </p>
          </div>
          <p className="text-surface-400 text-sm mt-4 leading-relaxed">
            Nie wyznaczyłem Inspektora Ochrony Danych (nie ma takiego obowiązku w tym przypadku).
            We wszystkich sprawach dotyczących danych osobowych możesz kontaktować się ze mną pod powyższym
            adresem e-mail. Staram się odpowiadać na wszystkie wiadomości w ciągu 72 godzin.
          </p>
        </Section>

        {/* 2. What data we collect */}
        <Section title="2. Jakie dane zbieramy">
          <p className="text-surface-400 leading-relaxed mb-4">
            Zbieramy wyłącznie dane niezbędne do świadczenia usług szkoły wspinaczkowej. Nie zbieramy nic ponad to.
          </p>

          <SubSection title="Rejestracja standardowa (e-mail i hasło)">
            <DataList items={[
              'Imię i nazwisko',
              'Adres e-mail',
              'Numer telefonu',
              'Pseudonim (nick)',
              'Hasło — przechowywane wyłącznie w postaci zaszyfrowanego hashu (bcrypt), nigdy w formie jawnej',
            ]} />
          </SubSection>

          <SubSection title="Rejestracja przez Google (OAuth 2.0)">
            <DataList items={[
              'Imię i nazwisko (pobrane z konta Google)',
              'Adres e-mail (pobrane z konta Google)',
              'Identyfikator konta Google (wewnętrzny, nieprzekazywany dalej)',
            ]} />
          </SubSection>

          <SubSection title="W trakcie korzystania z serwisu">
            <DataList items={[
              'Logi aktywności — historia rezerwacji i ich zmian (data, godzina, rodzaj akcji, np. utworzenie lub anulowanie rezerwacji)',
              'Dziennik działań administratora — kiedy administrator zmienił coś na Twoim koncie (np. nadał rolę, wylogował Cię ze wszystkich urządzeń, przygotował eksport Twoich danych, dodał trening)',
              'Rozliczenia — kwoty należne za zajęcia lub abonament oraz zapisane wpłaty (kwota i data); wpisuje je trener. Nie przechowujemy numerów kart ani rachunków bankowych',
              'Logi techniczne serwera — adres IP, czas i adres żądania; zamiast adresu e-mail zapisujemy w nich wewnętrzny identyfikator konta albo adres skrócony do pierwszej litery i domeny (np. j***@gmail.com)',
              'Preferencje językowe',
              'Zgoda na newsletter i jej timestamp (wymagany przez RODO jako dowód zgody)',
              'Zdjęcie profilowe (awatar) — opcjonalne; jeśli je dodasz, jest przycinane do koła w Twojej przeglądarce i przechowywane na serwerze w EOG. Możesz je w każdej chwili zmienić lub usunąć w ustawieniach konta',
            ]} />
          </SubSection>

          <SubSection title="Wiadomość przez formularz „Napisz do nas”">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              Formularz jest na stronie Kontakt, przy kursach i w kalendarzu. Można z niego korzystać bez konta.
              Wiadomość osoby bez konta trafia mailem do administratora oraz do panelu, z którego na nią
              odpowiada, a odpowiedź przychodzi na podany adres e-mail. Wiadomość osoby zalogowanej i odpowiedź
              na nią są tylko w aplikacji (Czat) — nie wysyłamy ich mailem. Administrator może też sam
              napisać w Czacie do osoby, która ma konto z potwierdzonym adresem; do osoby bez konta nie
              piszemy z własnej inicjatywy. Jeśli odpowiedź w Czacie czeka nieprzeczytana 2 dni, wysyłamy
              jedno przypomnienie mailem (między 9 a 20) — bez treści wiadomości, tylko z linkiem do Czatu.
              Kolejne przyjdzie dopiero po tym, jak zajrzysz do Czatu i znów zostawisz odpowiedź
              nieprzeczytaną. Takie
              przypomnienia wyłącza się w ustawieniach konta, w sekcji Powiadomienia email. Tam też możesz
              włączyć mail od razu po odpowiedzi zamiast przypomnienia po 2 dniach — również bez treści
              wiadomości. Gdy napiszesz w Czacie, administrator dostaje mail z Twoim imieniem i nazwiskiem
              oraz linkiem do rozmowy — także bez treści wiadomości. Pod ostatnią
              wiadomością w Czacie każda strona widzi, czy i kiedy druga otworzyła rozmowę: Ty widzisz, że
              odczytał ją zespół (bez informacji, kto konkretnie), a administrator — datę Twojego ostatniego
              wejścia do rozmowy.
            </p>
            <DataList items={[
              'Imię i adres e-mail — jeśli piszesz bez logowania; wiadomość zalogowanej osoby jest przypisana do jej konta',
              'Treść wiadomości i to, czego dotyczy (kurs albo dzień w kalendarzu)',
              'Język strony, z której wysłano wiadomość',
              'Odpowiedzi administratora i wiadomości, które sam napisał w Czacie',
              'Zdjęcia i pliki PDF dołączone w Czacie (tylko przy koncie) — zdjęcia są przekodowywane, co usuwa z nich metadane, w tym lokalizację; plik, który sam wysłałeś, możesz usunąć',
            ]} />
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Jeśli później założysz konto na ten sam adres e-mail i go potwierdzisz, wcześniejsze wiadomości
              pojawią się w zakładce Wiadomości na Twoim koncie. Dzieje się to dopiero po potwierdzeniu adresu,
              bo samo wpisanie go przy rejestracji niczego nie dowodzi.
            </p>
          </SubSection>

          <SubSection title="Dziennik przejść (każdy zalogowany)">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              Każde konto ma własny dziennik przejść wspinaczkowych. Wpisy tworzysz wyłącznie Ty i tylko Ty
              możesz je zmieniać. Część z nich pokazuje się publicznie na stronie Aktualności — co dokładnie
              i jak to wyłączyć, opisuje sekcja 5.
            </p>
            <DataList items={[
              'Data przejścia, rejon, skała (sektor) i nazwa drogi',
              'Dyscyplina (sport, boulder, trad), wycena i styl przejścia',
              'Opcjonalnie: liczba prób, ocena jakości drogi (0–5 gwiazdek) i Twój komentarz',
            ]} />
          </SubSection>

          <SubSection title="Kalendarz treningowy (tylko podopieczni)">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              Jeśli trener wyznaczy Cię jako podopiecznego, dostajesz osobisty kalendarz treningowy. Zbiera on
              dane, których reszta serwisu nie zbiera — dlatego przed pierwszym wejściem prosimy o osobną,
              wyraźną zgodę. Szczegóły opisuje sekcja 4.
            </p>
            <DataList items={[
              'Plan treningów — tytuł, opis, termin, oznaczenie wykonania lub jego cofnięcie',
              'Ocena zmęczenia RPE (skala 1–10) po treningu oraz Twój opisowy feedback',
              'Ocena RPE i notatka do odbytych rezerwacji z kalendarza zajęć',
              'Pomiary porannej wagi wraz z datami (jeden pomiar na dzień) oraz wyliczany z nich trend',
              'Cele treningowe i wagowe zakładane przez trenera — w tym waga startowa i docelowa oraz data osiągnięcia',
              'Komentarze w rozmowie z trenerem przy każdym treningu',
              'Materiały treningowe — linki oraz przesłane pliki (PDF, obrazy); wgrane pliki kasowane automatycznie po roku od dołączenia, linki zostają',
              'Zdjęcia i pliki PDF załączane przez Ciebie do wiadomości w rozmowie — kasowane automatycznie po roku',
              'Rejestr usunięć zaplanowanych treningów (tytuł i termin usuniętego wpisu) — służy wyłącznie do powiadomienia drugiej strony',
            ]} />
          </SubSection>

          <p className="text-surface-500 text-sm mt-4">
            Nie korzystamy z plików cookies śledzących, Google Analytics, Facebook Pixel ani żadnych innych narzędzi analitycznych.
            Filmy z YouTube i posty z Instagrama osadzone na stronie mogą zapisać ciasteczka tych serwisów — na ich zasadach.
          </p>
          <p className="text-surface-500 text-sm mt-2">
            Przy logowaniu przez Google zapisujemy w przeglądarce krótkotrwałe ciasteczka techniczne, potrzebne tylko do
            dokończenia tego logowania. Po założeniu konta przeglądarka przez dobę pamięta, że rejestracja odbyła się
            na tym urządzeniu, żeby link z maila mógł od razu potwierdzić adres.
          </p>
          <p className="text-surface-500 text-sm mt-2">
            Niezapisany tekst — np. rozpoczętą wiadomość do trenera albo opis treningu — aplikacja przechowuje
            wyłącznie w pamięci Twojej przeglądarki, na tym urządzeniu, żeby nie przepadł przy przypadkowym
            wyjściu. Nie trafia on na nasz serwer i znika po zapisaniu lub wysłaniu, po wylogowaniu albo po 7 dniach.
          </p>
        </Section>

        {/* 3. Purpose and legal basis */}
        <Section title="3. Cel i podstawa prawna przetwarzania">
          <div className="space-y-4">
            <LegalBasis
              purpose="Obsługa konta użytkownika i systemu rezerwacji"
              basis="Art. 6 ust. 1 lit. b RODO — przetwarzanie niezbędne do wykonania umowy (świadczenie usług szkoleniowych)"
            />
            <LegalBasis
              purpose="Wysyłka newslettera"
              basis="Art. 6 ust. 1 lit. a RODO — zgoda (możesz ją cofnąć w każdej chwili bez wpływu na zgodność z prawem przetwarzania przed cofnięciem)"
            />
            <LegalBasis
              purpose="Logi aktywności rezerwacyjnej, dziennik działań administratora i logi techniczne serwera"
              basis="Art. 6 ust. 1 lit. f RODO — uzasadniony interes administratora (bezpieczeństwo systemu, rozwiązywanie sporów i rozliczalność działań na danych)"
            />
            <LegalBasis
              purpose="Prowadzenie rozliczeń za zajęcia i abonament"
              basis="Art. 6 ust. 1 lit. b RODO — wykonanie umowy (świadczenie odpłatnych usług szkoleniowych)"
            />
            <LegalBasis
              purpose="Weryfikacja konta e-mail i odzyskiwanie hasła"
              basis="Art. 6 ust. 1 lit. b RODO — wykonanie umowy"
            />
            <LegalBasis
              purpose="Odpowiedź na wiadomość wysłaną przez formularz „Napisz do nas”"
              basis="Art. 6 ust. 1 lit. f RODO — uzasadniony interes administratora (odpowiedź na korespondencję), a gdy pytasz o zajęcia — art. 6 ust. 1 lit. b RODO (działania podejmowane na Twoje żądanie przed zawarciem umowy)"
            />
            <LegalBasis
              purpose="Prowadzenie planu treningowego podopiecznego (treningi, komentarze, materiały)"
              basis="Art. 6 ust. 1 lit. b RODO — wykonanie umowy o prowadzenie treningu"
            />
            <LegalBasis
              purpose="Pomiary wagi, trend wagowy, cele wagowe oraz oceny RPE i feedback po treningu"
              basis="Art. 9 ust. 2 lit. a RODO — wyraźna zgoda na przetwarzanie danych dotyczących zdrowia. Zgodę wyrażasz jednorazowo przed pierwszym wejściem do kalendarza i możesz ją wycofać w każdej chwili (patrz sekcja 4)"
            />
            <LegalBasis
              purpose="Publiczna lista „Ostatnie przejścia” w Aktualnościach (imię i nazwisko wraz z przejściem)"
              basis="Art. 6 ust. 1 lit. a RODO — Twoja zgoda, o którą pytamy przy pierwszym przejściu. Wycofasz ją w każdej chwili przełącznikiem w ustawieniach konta, który natychmiast usuwa wszystkie Twoje wpisy z listy (patrz sekcja 5; tam też podstawa dla osób, które były na liście, zanim zaczęliśmy pytać)"
            />
          </div>
          <p className="text-surface-400 text-sm mt-6 leading-relaxed">
            Podanie danych jest dobrowolne, ale niezbędne do założenia konta i korzystania z systemu rezerwacji —
            bez nich nie jesteśmy w stanie wyświadczyć usługi. Zgoda na newsletter jest w pełni dobrowolna i nie
            wpływa na możliwość korzystania z serwisu. Zgoda na dane kalendarza treningowego jest równie
            dobrowolna — jej brak zamyka wyłącznie kalendarz, reszta konta i rezerwacje działają normalnie.
          </p>
          <p className="text-surface-400 text-sm mt-3 leading-relaxed">
            Twoje dane <span className="text-surface-200 font-medium">nie są wykorzystywane do zautomatyzowanego
            podejmowania decyzji ani profilowania</span> w rozumieniu art. 22 RODO. W kalendarzu treningowym
            działają dwa automaty, ale żaden nie podejmuje decyzji wywołującej wobec Ciebie skutki prawne ani
            podobnie istotne: cel wagowy zamyka się sam, gdy trend osiągnie zadaną wartość, a trenerowi
            wyświetlany jest sygnał, gdy Twoja waga spada szybciej niż 1% tygodniowo.
          </p>
        </Section>

        {/* 4. Training calendar — the consent screen links straight here */}
        <Section id="kalendarz-treningowy" title="4. Kalendarz treningowy podopiecznego">
          <p className="text-surface-300 leading-relaxed mb-4">
            Kalendarz treningowy to jedyna część serwisu, w której zbieram dane o Twoim ciele: pomiary wagi,
            trend wagowy, ocenę zmęczenia po treningu i Twój opis samopoczucia. W tym kontekście traktuję je
            jako <span className="text-surface-200 font-medium">dane dotyczące zdrowia</span> — czyli kategorię,
            którą RODO chroni najmocniej. Dlatego nie wystarcza tu sama umowa: proszę Cię o odrębną, wyraźną zgodę,
            zanim po raz pierwszy otworzysz kalendarz.
          </p>

          <SubSection title="Kto ma dostęp">
            <p className="text-surface-400 text-sm leading-relaxed">
              Do danych Twojego kalendarza mam dostęp wyłącznie ja jako trener oraz Ty. Plan treningowy jest
              wspólny — trener widzi Twoje wykonania, oceny RPE, feedback, pomiary wagi i wykres trendu, bo bez
              tego nie da się prowadzić treningu. Dodatkowo trenerowi (i tylko jemu) wyświetlany jest sygnał,
              gdy waga spada szybciej niż 1% tygodniowo. Dane kalendarza nie są nikomu udostępniane, nie są
              publikowane ani wykorzystywane do marketingu. Inni użytkownicy serwisu nie widzą ich w żadnym zakresie.
            </p>
          </SubSection>

          <SubSection title="Zgoda i jej wycofanie">
            <p className="text-surface-400 text-sm leading-relaxed">
              Zgodę wyrażasz świadomym kliknięciem przed pierwszym wejściem do kalendarza — nie wynika ona z
              samego korzystania z serwisu ani z akceptacji regulaminu. Zapisuję datę i godzinę jej udzielenia
              jako wymagany przez RODO dowód. Zgodę możesz wycofać w każdej chwili, pisząc na adres podany w
              sekcji 1 lub 11 — wtedy usuwam Twoje dane treningowe i wagowe, a kalendarz przestaje być dostępny.
              Wycofanie nie wpływa na zgodność z prawem przetwarzania sprzed wycofania i nie ma żadnego wpływu
              na Twoje konto ani rezerwacje. Jeśli trener odbierze Ci status podopiecznego, zgoda wygasa
              automatycznie i ponowne włączenie kalendarza wymaga jej udzielenia od nowa.
            </p>
          </SubSection>

          <SubSection title="Wagę wpisujesz tylko Ty">
            <p className="text-surface-400 text-sm leading-relaxed">
              Nie istnieje możliwość, by trener wpisał lub zmienił Twoją wagę — to nie jest przeoczenie, tylko
              świadoma decyzja. Trener ma wyłącznie podgląd. Każdy pomiar możesz poprawić lub usunąć samodzielnie,
              w dowolnym momencie. Usunięcie pomiaru nigdy nie odbiera już osiągniętego celu.
            </p>
          </SubSection>

          <SubSection title="Załączniki w rozmowie">
            <p className="text-surface-400 text-sm leading-relaxed">
              Do wiadomości w rozmowie przy treningu możesz dołączyć zdjęcia (np. zdjęcie drogi, zrzut ekranu
              z zegarka) albo pliki PDF — do trzech na wiadomość. Zdjęcie jest przed wysłaniem przeliczane
              w Twojej przeglądarce, co usuwa z niego <span className="text-surface-200 font-medium">dane
              lokalizacji (GPS)</span> zapisane przez aparat; do mnie trafia już plik bez nich. Metadanych
              w pliku PDF nie da się w ten sposób usunąć i pozostają one nietknięte.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Załączniki <span className="text-surface-200 font-medium">nie są dostępne pod żadnym publicznym
              adresem</span> — żeby je zobaczyć, trzeba być zalogowanym jako Ty albo jako Twój trener.
              Znikają automatycznie po roku od wysłania; tekst wiadomości zostaje, a wiadomość, która była
              samym plikiem, znika w całości. Datę zniknięcia widzisz przy każdym załączniku i możesz usunąć
              swój plik wcześniej, w dowolnym momencie.
            </p>
          </SubSection>

          <SubSection title="Podopieczni niepełnoletni">
            <p className="text-surface-400 text-sm leading-relaxed">
              Dane dotyczące zdrowia osoby, która nie ukończyła 16 lat, przetwarzam wyłącznie za zgodą rodzica
              lub opiekuna prawnego. Jeśli podopieczny jest niepełnoletni, zgodę odbieram od opiekuna przed
              włączeniem kalendarza — kontaktowo, poza serwisem. Opiekun może ją wycofać na tych samych zasadach,
              co osoba pełnoletnia, pisząc na adres kontaktowy.
            </p>
          </SubSection>
        </Section>

        {/* 5. How long we keep the data */}
        {/* 5. Public ascents list — the logbook tab links here */}
        <Section id="lista-przejsc" title="5. Publiczna lista przejść">
          <p className="text-surface-300 leading-relaxed mb-4">
            W zakładce Aktualności działa lista <span className="text-surface-200 font-medium">„Ostatnie
            przejścia"</span> — piętnaście najnowszych przejść zapisanych przez użytkowników serwisu. Lista jest
            dostępna publicznie, także dla osób bez konta, i pokazuje imię oraz nazwisko autora wpisu.
            To jedyne miejsce w serwisie, w którym Twoje dane trafiają na stronę widoczną dla wszystkich.
          </p>

          <SubSection title="Co jest publikowane">
            <DataList items={[
              'Imię i nazwisko',
              'Nazwa drogi, wycena i styl przejścia',
              'Rejon i skała (sektor)',
              'Dyscyplina oraz data przejścia',
            ]} />
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              <span className="text-surface-200 font-medium">Nigdy nie publikujemy</span> Twojego komentarza do
              przejścia, liczby prób ani oceny jakości drogi — te pola zostają wyłącznie w Twoim dzienniku.
              Nie publikujemy też adresu e-mail, telefonu ani żadnych danych z kalendarza treningowego.
            </p>
          </SubSection>

          <SubSection title="Twoja zgoda i wiek">
            <p className="text-surface-400 text-sm leading-relaxed">
              O publikacji decydujesz Ty (art. 6 ust. 1 lit. a RODO). Przy zapisywaniu pierwszego przejścia pytamy,
              czy pokazywać Twoje przejścia publicznie. Dopóki nie odpowiesz, nic nie publikujemy, a odmowa niczego
              w dzienniku nie ogranicza. Zgodzić się może tylko osoba, która ma skończone 16 lat: zapisujemy datę
              tego potwierdzenia i przechowujemy ją tak długo, jak konto.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              To pytanie zadajemy od stycznia 2027. Osoby, które prowadziły dziennik wcześniej i nie wyłączyły
              publikacji, zostają na liście na podstawie uzasadnionego interesu administratora (art. 6 ust. 1 lit. f RODO), czyli pokazania
              aktywności społeczności szkoły. Jeśli Cię to dotyczy, masz prawo sprzeciwu (art. 21 RODO) i nie musisz
              go uzasadniać: wystarczy wyłączyć przełącznik opisany niżej.
            </p>
          </SubSection>

          <SubSection title="Kto jeszcze widzi Twój dziennik">
            <p className="text-surface-400 text-sm leading-relaxed">
              Ten sam przełącznik decyduje o jeszcze jednym: dopóki jest włączony, Twój dziennik przejść widzi
              również <span className="text-surface-200 font-medium">trener w panelu administracyjnym</span> —
              w całości, razem z komentarzem, liczbą prób i oceną drogi, których publiczna lista nigdy nie
              pokazuje. Nie ma tam możliwości edycji: wpisy do dziennika dodajesz i zmieniasz wyłącznie Ty.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Wyjątek: jeśli trener prowadzi Twój <span className="text-surface-200 font-medium">indywidualny
              kalendarz treningowy</span> (sekcja 4), widzi Twój dziennik niezależnie od tego ustawienia —
              wyłączenie przełącznika zdejmuje Cię wtedy z publicznej listy, ale nie kończy współpracy
              treningowej. Informację o tym, w którym z tych stanów jesteś, masz nad samym dziennikiem.
            </p>
          </SubSection>

          <SubSection title="Jak się wypisać">
            <p className="text-surface-400 text-sm leading-relaxed">
              W ustawieniach konta znajdziesz przełącznik <span className="text-surface-200 font-medium">„Udostępniaj
              moje przejścia"</span>. Wyłączenie go usuwa z listy <span className="text-surface-200
              font-medium">wszystkie</span> Twoje przejścia natychmiast — nie po jakimś czasie i bez potrzeby
              kontaktu ze mną. Możesz je włączyć z powrotem w dowolnym momencie. Sam dziennik działa niezależnie
              od tego ustawienia: wpisy, statystyki i eksporty pozostają Twoje.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Nad swoim dziennikiem widzisz informację, w którym z tych stanów aktualnie jesteś, wraz ze
              skrótem do ustawień — żeby publikacja nigdy nie była dla Ciebie zaskoczeniem.
            </p>
          </SubSection>

          <SubSection title="Wyszukiwarki i usunięcie wpisu">
            <p className="text-surface-400 text-sm leading-relaxed">
              Strona Aktualności jest publiczna, więc opublikowane wpisy mogą zostać zaindeksowane przez
              wyszukiwarki lub zapisane w ich pamięci podręcznej. Po wyłączeniu publikacji wpis znika z serwisu
              natychmiast, ale usunięcie go z cache'u zewnętrznej wyszukiwarki pozostaje poza moją kontrolą i
              może potrwać. Usunięcie samego przejścia z dziennika (albo całego konta) również zdejmuje je z listy.
            </p>
          </SubSection>
        </Section>

        <Section title="6. Jak długo przechowujemy dane">
          <div className="space-y-3 text-surface-300 leading-relaxed">
            <p>
              <span className="text-surface-200 font-medium">Dane konta</span> — przechowywane przez cały czas istnienia konta.
              Po jego usunięciu wszystkie Twoje dane są trwale i nieodwracalnie usuwane z bazy danych.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Historia rezerwacji</span> — powiązana z Twoim kontem
              i przechowywana przez cały czas jego istnienia. Po usunięciu konta jest trwale i nieodwracalnie
              usuwana razem z pozostałymi danymi.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Konto niepotwierdzone</span> — jeśli nie klikniesz linku
              weryfikacyjnego, konto wraz ze wszystkimi danymi jest automatycznie usuwane po 7 dniach od rejestracji
              (dzień wcześniej wysyłamy przypomnienie).
            </p>
            <p>
              <span className="text-surface-200 font-medium">Logi aktywności</span> — usuwane automatycznie razem z kontem
              (kaskadowe usunięcie na poziomie bazy danych). Nie ma możliwości ich odzyskania po usunięciu konta.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Dziennik działań administratora</span> — sam wpis
              (który administrator, co zrobił i kiedy) zostaje, bo dokumentuje działania na danych, także samo
              usunięcie konta. W chwili usunięcia Twojego konta znika z niego jednak wszystko, co Cię identyfikuje:
              imię, nazwisko i adres e-mail nie są zapisywane w treści wpisu, tylko odczytywane z konta, którego
              już nie ma. Zostaje wyłącznie informacja „konto usunięte”.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Rozliczenia i wpłaty</span> — po usunięciu konta
              zostają w ewidencji przychodów, ale bez danych osobowych: zostaje kwota, data i termin, którego
              dotyczyły, a znikają imię, nazwisko, adres e-mail i powiązanie z kontem. Takich zapisów nie da się
              już z nikim połączyć. Zachowujemy je, bo przepisy o rachunkowości i podatkach wymagają
              przechowywania dokumentacji rozliczeniowej (art. 17 ust. 3 lit. b RODO).
            </p>
            <p>
              <span className="text-surface-200 font-medium">Logi techniczne serwera</span> — nadpisywane automatycznie
              w miarę przyrostu nowych wpisów. Nie zawierają Twojego imienia, nazwiska ani pełnego adresu e-mail.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Kopie zapasowe</span> — dobowe kopie bazy i przesłanych plików (np. zdjęć,
              materiałów i załączników) są przechowywane przez 7 dni na serwerze i do 40 dni w zaszyfrowanych archiwach na Google Drive i w Oracle Cloud. Dodatkowo przed dużymi
              zmianami technicznymi (np. aktualizacją bazy danych) wykonujemy jednorazową kopię, przechowywaną do
              90 dni. Po tych terminach kopie są usuwane automatycznie i trwale (nie trafiają do kosza). Oznacza to,
              że usunięte dane i pliki mogą pozostawać w kopiach najdłużej przez 40 dni, a jeśli w tym okresie
              wykonano kopię przed zmianą techniczną — najdłużej przez 90 dni. Dłuższy okres jest konieczny, aby
              serwis dało się odtworzyć także po awarii wykrytej z opóźnieniem (np. błędzie, który uszkodził dane
              kilka tygodni wcześniej). Kopie służą wyłącznie odtworzeniu serwisu po awarii, nie są przeszukiwane
              w żadnym innym celu i nie są wykorzystywane do przywracania usuniętych kont.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Wysłane wiadomości e-mail</span> — wiadomości wysłane
              do Ciebie przez serwis zostają w Twojej skrzynce. Gdy sam usuniesz konto, administrator dostaje jedno
              powiadomienie z Twoim imieniem i nazwiskiem, adresem e-mail i numerem telefonu oraz liczbą
              zwolnionych miejsc na zajęciach — żeby wiedział, czyje rezerwacje zniknęły z grafiku. Nie jest ono
              nigdzie dalej przetwarzane.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Tokeny bezpieczeństwa</span> (weryfikacja e-mail: 24h, reset hasła: 1h,
              sesja: 7 dni) — usuwane automatycznie po wygaśnięciu przez wbudowany mechanizm czyszczenia. Wyjątkiem jest token
              weryfikacji e-mail: przestaje działać po 24 godzinach, ale jego skrót (hash) usuwamy po 7 dniach od
              wysłania linku — dzięki temu ze starego linku można poprosić o nowy.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Timestamp zgody na newsletter</span> — przechowywany do momentu
              usunięcia konta jako wymagany przez RODO dowód wyrażonej zgody.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Wiadomości z formularza „Napisz do nas”</span> — każda
              wiadomość i każda odpowiedź, razem z dołączonymi zdjęciami i plikami PDF, jest usuwana automatycznie
              po roku od wysłania. Wcześniej znika razem z kontem albo gdy administrator usunie rozmowę. Kopia
              wiadomości, która trafiła mailem do skrzynki administratora, zostaje w tej skrzynce.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Zdjęcie profilowe (awatar)</span> — przechowywane do momentu jego
              usunięcia przez Ciebie lub usunięcia konta; trwale usuwane razem z kontem.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Dane kalendarza treningowego</span> — przechowywane przez czas
              trwania współpracy trenerskiej. Po jej zakończeniu lub po wycofaniu zgody usuwam dane treningowe
              i wagowe najpóźniej w ciągu 30 dni. Poszczególne wpisy — treningi, pomiary wagi, materiały —
              możesz usuwać samodzielnie w każdej chwili. Rejestr usunięć zaplanowanych treningów kasuje się
              sam po 60 dniach. Przesłane pliki znikają z serwera razem z wpisem, do którego były dołączone,
              a dodatkowo kasują się same po roku: materiały dołączone do treningu — rok od dołączenia
              (datę widzisz przy pliku), załączniki wysłane w rozmowie — rok od wysłania. Linki nie znikają,
              bo nie są plikiem na serwerze.
            </p>
          </div>
        </Section>

        {/* 6. Who we share the data with */}
        <Section title="7. Komu powierzamy dane">
          <p className="text-surface-300 leading-relaxed font-medium text-lg mb-4">
            Nie sprzedajemy ani nie udostępniamy Twoich danych w celach komercyjnych.
          </p>
          <p className="text-surface-400 leading-relaxed mb-4">
            Twoje dane osobowe nie są sprzedawane, wynajmowane ani przekazywane żadnym podmiotom trzecim w celach
            marketingowych ani reklamowych. Korzystamy z zaufanych, zewnętrznych dostawców usług, którzy przetwarzają
            dane wyłącznie w celu świadczenia nam swoich usług i tylko w zakresie niezbędnym do działania serwisu —
            zgodnie z regulaminami tych usług oraz obowiązującymi przepisami o ochronie danych:
          </p>
          <div className="space-y-3">
            <InfoItem
              title="Oracle Cloud Infrastructure (EOG)"
              description="Serwer aplikacji, baza danych i zaszyfrowane kopie zapasowe zlokalizowane w regionie europejskim (Frankfurt, Niemcy)."
            />
            <InfoItem
              title="Zewnętrzny dostawca poczty e-mail (SMTP)"
              description="Wykorzystywany wyłącznie do dostarczenia wiadomości (weryfikacja konta, newsletter, reset hasła). Dostawca nie przetwarza Twoich danych w żadnym innym celu."
            />
            <InfoItem
              title="Google LLC (logowanie przez Google oraz kopie zapasowe)"
              description="Jeśli wybierzesz logowanie przez Google, Twoje podstawowe dane profilowe są przekazywane zgodnie z warunkami Google OAuth 2.0. Ponadto zaszyfrowane kopie zapasowe bazy danych i przesłanych plików przechowywane są na prywatnym, niepublicznym dysku Google Drive."
            />
            <InfoItem
              title="Cloudflare, Inc. (sieć dostarczania treści i ochrona przed atakami)"
              description="Ruch do serwisu przechodzi przez sieć Cloudflare, która chroni go przed atakami i przyspiesza ładowanie strony. Cloudflare przetwarza przy tym techniczne dane połączenia, w tym adres IP; nie dostaje dostępu do bazy danych."
            />
          </div>
          <p className="text-surface-400 leading-relaxed mt-4">
            W aktualnościach, na stronie z filmami i w materiałach treningowych pokazuję filmy z YouTube i posty
            z Instagrama. Miniatury i odtwarzacze wczytują się z serwerów Google (YouTube) i Meta (Instagram),
            które — jak przy każdym wyświetleniu strony — otrzymują przy tym standardowe informacje techniczne,
            np. adres IP. Korzystają z nich na zasadach opisanych w swoich politykach prywatności. Podstawą jest
            mój uzasadniony interes: pokazanie filmów i ćwiczeń (art. 6 ust. 1 lit. f RODO).
          </p>
          <div className="mt-4 bg-surface-800/50 rounded-xl p-4">
            <p className="text-surface-200 font-medium text-sm mb-1">Przekazywanie danych poza EOG</p>
            <p className="text-surface-500 text-sm leading-relaxed">
              Serwer i baza danych pozostają w EOG. W zakresie usług Google (logowanie przez Google oraz kopie
              zapasowe na Google Drive) i Cloudflare — dostawców z siedzibą w USA — niektóre dane mogą być
              przetwarzane poza EOG.
              Kopia zapasowa obejmuje całą bazę i przesłane pliki, a więc również dane kalendarza treningowego; jest zaszyfrowana
              przed wysłaniem i trafia na prywatny, niepubliczny dysk Google Drive, a druga zaszyfrowana kopia zostaje w EOG.
              Transfer odbywa się na podstawie programu EU‑US Data Privacy Framework (Google i Cloudflare są certyfikowane)
              oraz standardowych klauzul umownych zatwierdzonych przez Komisję Europejską (SCC), które zapewniają
              odpowiedni poziom ochrony. Kopię stosowanych zabezpieczeń możesz uzyskać, kontaktując się ze mną.
            </p>
          </div>
        </Section>

        {/* 7. Your rights */}
        <Section title="8. Twoje prawa">
          <p className="text-surface-400 leading-relaxed mb-4">
            Na podstawie RODO przysługują Ci następujące prawa:
          </p>
          <div className="space-y-3">
            <Right title="Prawo dostępu" description="Możesz w każdej chwili zapytać, jakie Twoje dane przechowujemy." />
            <Right title="Prawo do sprostowania" description="Jeśli Twoje dane są nieprawidłowe lub niekompletne, możesz je poprawić w ustawieniach konta." />
            <Right title="Prawo do usunięcia („prawo do bycia zapomnianym”)" description="Możesz usunąć swoje konto w ustawieniach albo poprosić o to mailowo na adres kontaktowy. Usunięcie jest natychmiastowe i trwałe: z bazy znikają konto, rezerwacje, listy rezerwowe, kalendarz treningowy, dziennik przejść, wiadomości i przesłane pliki, a z dziennika działań administratora i z rozliczeń — Twoje imię, nazwisko i adres e-mail (kwoty i daty wpłat zostają bez nich, patrz sekcja 6). Nie ma możliwości przywrócenia konta. Jedyne wyjątki opisuje sekcja 6: zaszyfrowane kopie zapasowe (najdłużej 40 dni, a jeśli w tym czasie wykonano kopię przed zmianą techniczną — 90 dni) oraz wiadomości e-mail, które już zostały wysłane." />
            <Right title="Prawo do ograniczenia przetwarzania" description="Możesz zażądać ograniczenia przetwarzania Twoich danych w określonych przypadkach." />
            <Right title="Prawo do przenoszalności" description="Możesz zażądać przekazania Twoich danych w ustrukturyzowanym, powszechnie używanym formacie." />
            <Right title="Prawo sprzeciwu" description="Możesz wnieść sprzeciw wobec przetwarzania danych opartego na uzasadnionym interesie." />
            <Right title="Cofnięcie zgody na newsletter" description="Możesz zrezygnować z newslettera w każdej chwili — przez link wypisania w każdym mailu lub w ustawieniach konta. Cofnięcie zgody nie wpływa na zgodność z prawem przetwarzania sprzed cofnięcia." />
            <Right title="Cofnięcie zgody na dane kalendarza treningowego" description="Możesz ją wycofać w każdej chwili, pisząc na adres kontaktowy — usuwam wtedy dane treningowe i wagowe, a kalendarz przestaje być dostępny. Twoje konto i rezerwacje pozostają nienaruszone." />
          </div>
          <p className="text-surface-400 text-sm mt-6 leading-relaxed">
            Przysługuje Ci również prawo wniesienia skargi do organu nadzorczego — Prezesa Urzędu Ochrony Danych Osobowych
            (PUODO), ul. Stawki 2, 00-193 Warszawa.
          </p>
        </Section>

        {/* 8. Data security */}
        <Section title="9. Bezpieczeństwo danych">
          <p className="text-surface-400 leading-relaxed mb-4">
            Stosuję wielowarstwowe zabezpieczenia techniczne, aby chronić Twoje dane:
          </p>
          <DataList items={[
            'Hasła przechowywane wyłącznie jako hash bcrypt — nawet ja nie znam Twojego hasła',
            'Tokeny bezpieczeństwa hashowane algorytmem SHA-256 przed zapisem w bazie danych',
            'Szyfrowane połączenie HTTPS na całej stronie',
            'Tokeny JWT z krótkim czasem życia (15 minut) — minimalizacja ryzyka przy ewentualnym wycieku',
            'Konta blokowane automatycznie po wielokrotnych nieudanych próbach logowania',
            'Ograniczenie liczby żądań (rate limiting) — ochrona przed atakami brute-force',
            'Restrykcyjna walidacja przesyłanych plików — ochrona przed atakami path traversal',
          ]} />
        </Section>

        {/* 9. Policy changes */}
        <Section title="10. Zmiany polityki prywatności">
          <p className="text-surface-400 leading-relaxed">
            W przypadku istotnych zmian w polityce prywatności poinformuję Cię o tym z wyprzedzeniem —
            przez e-mail lub komunikat w serwisie. Data ostatniej aktualizacji jest zawsze widoczna na górze tej strony.
            Zachęcam do jej okresowego przeglądania.
          </p>
        </Section>

        {/* 10. Contact */}
        <Section title="11. Kontakt w sprawach danych osobowych">
          <p className="text-surface-400 leading-relaxed">
            Jeśli masz pytania dotyczące przetwarzania Twoich danych osobowych, chcesz skorzystać z przysługujących
            Ci praw lub masz jakiekolwiek wątpliwości — napisz do mnie. Potraktuję każde zgłoszenie poważnie
            i odpowiem tak szybko, jak to możliwe.
          </p>
          <a
            href="mailto:mateusz.nawratek@outlook.com"
            className="inline-block mt-4 text-primary-400 hover:text-primary-300 transition-colors font-medium"
          >
            mateusz.nawratek@outlook.com
          </a>
        </Section>

      </div>
    </div>
  )
}

// ==================== English version ====================

function PrivacyPolicyEn({ logo }: { logo: string }) {
  return (
    <div className="min-h-screen bg-surface-950">
      {/* Hero */}
      <div className="relative overflow-hidden bg-gradient-to-b from-surface-900 to-surface-950 border-b border-surface-800">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-primary-700 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-4 py-16 sm:py-24 text-center">
          <img src={logo} alt={CONTACT.clubName} className="h-20 sm:h-24 mx-auto mb-6 drop-shadow-lg" />
          <h1 className="text-3xl sm:text-4xl font-bold text-surface-100 mb-3">Privacy Policy</h1>
          <p className="text-surface-400 text-lg max-w-xl mx-auto">
            Transparency and security of your data are my top priority.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-4xl mx-auto px-4 py-12 sm:py-16 space-y-6">

        {/* Intro */}
        <div className="bg-surface-900 border border-surface-800 rounded-2xl p-6 sm:p-8">
          <p className="text-surface-300 leading-relaxed">
            I care deeply about your personal data and will always make every effort to protect it properly.
            This privacy policy explains what data I collect, for what purpose and on what legal basis,
            how long I store it, and what rights you have. It is written in a clear and straightforward
            way — without unnecessary legal jargon.
          </p>
          <p className="text-surface-300 leading-relaxed mt-4">
            This Policy is informational in nature. By using your account, you confirm that you are aware of how
            your data is processed. I process account data on the basis of a contract (Art. 6(1)(b) GDPR), while
            consents — for the newsletter and for training-calendar data — are voluntary and can be withdrawn at
            any time. If your coach has designated you as an athlete, start with section 4: it describes the data
            the training calendar collects and the consent I ask for before you first open it.
          </p>
          <p className="text-surface-500 text-sm mt-4">Last updated: {LAST_UPDATED_EN}</p>
        </div>

        {/* 1 */}
        <Section title="1. Data Controller">
          <p className="text-surface-300 leading-relaxed">The controller of your personal data is:</p>
          <div className="mt-4 bg-surface-800/50 rounded-xl p-4 space-y-1 text-surface-300 text-sm">
            <p className="font-semibold text-surface-200">Next Step Pro Mateusz Nawratek</p>
            <p>ul. Dworcowa 41, 44-190 Knurów, Poland</p>
            <p>Tax ID (NIP): 9691485543</p>
            <p>
              E-mail:{' '}
              <a href="mailto:mateusz.nawratek@outlook.com" className="text-primary-400 hover:text-primary-300 transition-colors">
                mateusz.nawratek@outlook.com
              </a>
            </p>
          </div>
          <p className="text-surface-400 text-sm mt-4 leading-relaxed">
            I have not appointed a Data Protection Officer (there is no such obligation in this case).
            For any questions regarding your personal data, please contact me at the e-mail address above.
            I aim to respond to all messages within 72 hours.
          </p>
        </Section>

        {/* 2 */}
        <Section title="2. What Data We Collect">
          <p className="text-surface-400 leading-relaxed mb-4">
            We collect only the data necessary to provide climbing school services. Nothing beyond that.
          </p>
          <SubSection title="Standard registration (email & password)">
            <DataList items={[
              'First and last name',
              'E-mail address',
              'Phone number',
              'Nickname',
              'Password — stored exclusively as an encrypted hash (bcrypt), never in plain text',
            ]} />
          </SubSection>
          <SubSection title="Registration via Google (OAuth 2.0)">
            <DataList items={[
              'First and last name (retrieved from your Google account)',
              'E-mail address (retrieved from your Google account)',
              'Google account identifier (internal, not shared with third parties)',
            ]} />
          </SubSection>
          <SubSection title="During use of the service">
            <DataList items={[
              'Activity logs — booking history and changes (date, time, action type, e.g. reservation created or cancelled)',
              'Administrator action log — when an administrator changed something on your account (e.g. granted a role, signed you out of all devices, prepared an export of your data, added a training session)',
              'Settlements — amounts due for classes or a subscription and recorded payments (amount and date); entered by the coach. We do not store card or bank account numbers',
              'Server technical logs — IP address, time and address of the request; instead of your e-mail address they hold an internal account identifier or the address shortened to its first letter and domain (e.g. j***@gmail.com)',
              'Language preferences',
              'Newsletter consent and its timestamp (required by GDPR as proof of consent)',
              'Profile picture (avatar) — optional; if you add one, it is cropped to a circle in your browser and stored on the server within the EEA. You can change or remove it at any time in account settings',
            ]} />
          </SubSection>
          <SubSection title="A message through the “Write to us” form">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              The form is on the Contact page, on course pages and in the calendar. It can be used without an
              account. A message from someone without an account reaches the administrator by e-mail and in the
              panel used to answer it, and the reply goes to the e-mail address given. A signed-in person’s
              message and the reply to it stay in the app only (Chat) — we do not send them by e-mail. The
              administrator may also write first in Chat to someone with an account and a confirmed
              address; we never write first to someone without an account. If a reply in Chat stays unread
              for 2 days, we send one reminder by e-mail (between 9 am and 8 pm, Polish time) — without the
              message, only a link to Chat. Another comes only after you have looked into Chat and left a
              reply unread again. These
              reminders are turned off in account settings, under Email notifications. There you can also
              switch on an e-mail right after a reply instead of the reminder after 2 days — likewise without
              the message. When you write in Chat, the administrator gets an e-mail with your name and a link
              to the conversation — also without the message. Under the newest
              message in Chat, each side sees whether and when the other opened the conversation: you see
              that the team has read it (not which person), and the administrator sees when you opened it.
            </p>
            <DataList items={[
              'Name and e-mail address — if you write without signing in; a signed-in person’s message is attached to their account',
              'The message and what it is about (a course or a day in the calendar)',
              'The language of the page the message was sent from',
              'The administrator’s replies, and messages they wrote first in Chat',
              'Photos and PDF files attached in Chat (with an account only) — photos are re-encoded, which strips their metadata, location included; a file you sent yourself you can remove',
            ]} />
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              If you later create an account with the same e-mail address and confirm it, your earlier messages
              appear under Messages in your account. This happens only once the address is confirmed, because
              typing it into a sign-up form proves nothing.
            </p>
          </SubSection>
          <SubSection title="Climbing logbook (every signed-in user)">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              Every account has its own climbing logbook. Only you create the entries and only you can change
              them. Some of what they contain is shown publicly on the News page — section 5 covers exactly
              what, and how to switch it off.
            </p>
            <DataList items={[
              'Date climbed, area, crag (sector) and route name',
              'Discipline (sport, boulder, trad), grade and style of ascent',
              'Optionally: number of attempts, route quality rating (0–5 stars) and your comment',
            ]} />
          </SubSection>

          <SubSection title="Training calendar (athletes only)">
            <p className="text-surface-400 text-sm leading-relaxed mb-3">
              If your coach designates you as an athlete, you get a personal training calendar. It collects data
              the rest of the site does not — which is why I ask for separate, explicit consent before you first
              open it. Section 4 covers the details.
            </p>
            <DataList items={[
              'Training plan — title, description, date, and marking a session done or undone',
              'Perceived exertion rating RPE (1–10) after a session and your written feedback',
              'RPE rating and note for attended bookings from the class calendar',
              'Morning weigh-ins with their dates (one reading per day) and the trend calculated from them',
              'Training and weight goals set by your coach — including starting weight, target weight and the date achieved',
              'Messages in the thread with your coach on each training session',
              'Training materials — links and uploaded files (PDF, images); uploaded files are deleted automatically a year after they are attached, links stay',
              'Photos and PDFs you attach to messages in the conversation — deleted automatically after a year',
              'A register of deleted upcoming sessions (title and date of the removed entry) — used solely to notify the other side',
            ]} />
          </SubSection>
          <p className="text-surface-500 text-sm mt-4">
            We do not use tracking cookies, Google Analytics, Facebook Pixel, or any other analytics tools.
            YouTube videos and Instagram posts embedded on the site may set those services' own cookies, on their terms.
          </p>
          <p className="text-surface-500 text-sm mt-2">
            When you sign in with Google we store short-lived technical cookies in your browser, needed only to finish
            that sign-in. After you create an account, your browser remembers for a day that the registration happened
            on this device, so that the link in the email can confirm your address straight away.
          </p>
          <p className="text-surface-500 text-sm mt-2">
            Unsaved text — such as a message to your coach you have started or a training description — is kept
            only in your browser's storage on this device, so that it is not lost if you leave by accident. It is
            never sent to our server and disappears once saved or sent, when you log out, or after 7 days.
          </p>
        </Section>

        {/* 3 */}
        <Section title="3. Purpose and Legal Basis for Processing">
          <div className="space-y-4">
            <LegalBasis
              purpose="Managing user account and booking system"
              basis="Art. 6(1)(b) GDPR — processing necessary for the performance of a contract (provision of training services)"
            />
            <LegalBasis
              purpose="Sending the newsletter"
              basis="Art. 6(1)(a) GDPR — consent (you may withdraw it at any time without affecting the lawfulness of processing prior to withdrawal)"
            />
            <LegalBasis
              purpose="Booking activity logs, the administrator action log and server technical logs"
              basis="Art. 6(1)(f) GDPR — legitimate interest of the controller (system security, dispute resolution and accountability for actions on data)"
            />
            <LegalBasis
              purpose="Keeping settlements for classes and subscriptions"
              basis="Art. 6(1)(b) GDPR — performance of a contract (provision of paid training services)"
            />
            <LegalBasis
              purpose="E-mail verification and password recovery"
              basis="Art. 6(1)(b) GDPR — performance of a contract"
            />
            <LegalBasis
              purpose="Replying to a message sent through the “Write to us” form"
              basis="Art. 6(1)(f) GDPR — the administrator’s legitimate interest (answering correspondence), and when you ask about classes — Art. 6(1)(b) GDPR (steps taken at your request before entering into a contract)"
            />
            <LegalBasis
              purpose="Running an athlete's training plan (sessions, comments, materials)"
              basis="Art. 6(1)(b) GDPR — performance of the coaching agreement"
            />
            <LegalBasis
              purpose="Weigh-ins, weight trend, weight goals, RPE ratings and post-session feedback"
              basis="Art. 9(2)(a) GDPR — explicit consent to processing data concerning health. You give it once, before first opening the calendar, and may withdraw it at any time (see section 4)"
            />
            <LegalBasis
              purpose="The public “Recent ascents” list on the News page (full name alongside the ascent)"
              basis="Art. 6(1)(a) GDPR — your consent, which we ask for at your first ascent. You may withdraw it at any time with the switch in your account settings, which removes all of your entries from the list immediately (see section 5, which also gives the basis for people who were on the list before we started asking)"
            />
          </div>
          <p className="text-surface-400 text-sm mt-6 leading-relaxed">
            Providing your data is voluntary but necessary to create an account and use the booking system —
            without it we cannot provide the service. Newsletter consent is entirely voluntary and does not
            affect your ability to use the service. Consent to training-calendar data is equally voluntary —
            withholding it closes the calendar only; the rest of your account and your bookings work as usual.
          </p>
          <p className="text-surface-400 text-sm mt-3 leading-relaxed">
            Your data is <span className="text-surface-200 font-medium">not used for automated
            decision-making or profiling</span> within the meaning of Art. 22 GDPR. Two automatic mechanisms do
            run in the training calendar, but neither makes a decision producing legal or similarly significant
            effects for you: a weight goal closes itself once the trend reaches the target, and the coach is
            shown a signal when your weight drops faster than 1% per week.
          </p>
        </Section>

        {/* 4 — the consent screen links straight here */}
        <Section id="kalendarz-treningowy" title="4. The Athlete's Training Calendar">
          <p className="text-surface-300 leading-relaxed mb-4">
            The training calendar is the only part of the service where I collect data about your body: weigh-ins,
            weight trend, perceived exertion after a session and your description of how you felt. In this context
            I treat it as <span className="text-surface-200 font-medium">data concerning health</span> — the
            category GDPR protects most strictly. A contract is therefore not enough here: I ask you for separate,
            explicit consent before you open the calendar for the first time.
          </p>

          <SubSection title="Who has access">
            <p className="text-surface-400 text-sm leading-relaxed">
              Only you and I, as your coach, have access to your calendar data. The training plan is shared — the
              coach sees your completed sessions, RPE ratings, feedback, weigh-ins and trend chart, because
              coaching is impossible without them. The coach (and only the coach) is additionally shown a signal
              when weight drops faster than 1% per week. Calendar data is never shared with anyone, published, or
              used for marketing. Other users of the service cannot see any of it.
            </p>
          </SubSection>

          <SubSection title="Consent and its withdrawal">
            <p className="text-surface-400 text-sm leading-relaxed">
              You give consent by a deliberate click before first opening the calendar — it never follows from
              merely using the service or accepting the terms. I store the date and time it was given as the proof
              GDPR requires. You may withdraw it at any time by writing to the address in section 1 or 11 — I then
              delete your training and weight data and the calendar becomes unavailable. Withdrawal does not affect
              the lawfulness of processing prior to it and has no effect on your account or bookings. If the coach
              removes your athlete status, the consent expires automatically, and switching the calendar back on
              requires giving it again.
            </p>
          </SubSection>

          <SubSection title="Only you record your weight">
            <p className="text-surface-400 text-sm leading-relaxed">
              There is no way for the coach to enter or change your weight — that is a deliberate decision, not an
              oversight. The coach has read access only. You can correct or delete any reading yourself, at any
              time. Deleting a reading never takes away a goal you have already achieved.
            </p>
          </SubSection>

          <SubSection title="Attachments in the conversation">
            <p className="text-surface-400 text-sm leading-relaxed">
              You can attach photos (a shot of a route, a screenshot from your watch) or PDF files to a message in
              the thread beside a training — up to three per message. A photo is re-encoded in your browser before
              it is sent, which removes the <span className="text-surface-200 font-medium">location data (GPS)</span>
              the camera wrote into it; what reaches me no longer carries it. Metadata inside a PDF cannot be
              removed this way and stays untouched.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Attachments are <span className="text-surface-200 font-medium">not available at any public
              address</span> — seeing one requires being signed in as you or as your coach. They are deleted
              automatically a year after they were sent; the text of the message remains, and a message that was
              nothing but the file disappears with it. The removal date is shown next to every attachment, and you
              can delete your own file sooner at any time.
            </p>
          </SubSection>

          <SubSection title="Athletes under 16">
            <p className="text-surface-400 text-sm leading-relaxed">
              I process health data of a person under 16 only with the consent of a parent or legal guardian. If
              the athlete is a minor, I obtain that consent from the guardian before enabling the calendar —
              directly, outside the service. The guardian may withdraw it on the same terms as an adult, by
              writing to the contact address.
            </p>
          </SubSection>
        </Section>

        {/* 5 */}
        {/* 5. Public ascents list — the logbook tab links here */}
        <Section id="lista-przejsc" title="5. Public Ascents List">
          <p className="text-surface-300 leading-relaxed mb-4">
            The News page carries a <span className="text-surface-200 font-medium">“Recent ascents”</span> list —
            the fifteen newest ascents logged by users of the site. The list is public, visible to people without an
            account too, and it shows the full name of whoever logged the entry. It is the only place on the site
            where your data appears on a page everyone can see.
          </p>

          <SubSection title="What is published">
            <DataList items={[
              'First and last name',
              'Route name, grade and style of ascent',
              'Area and crag (sector)',
              'Discipline and the date climbed',
            ]} />
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              We <span className="text-surface-200 font-medium">never publish</span> your comment on an ascent,
              the number of attempts or your route rating — those stay in your logbook alone. Nor do we publish
              your email address, phone number or anything from the training calendar.
            </p>
          </SubSection>

          <SubSection title="Your consent and your age">
            <p className="text-surface-400 text-sm leading-relaxed">
              Publication is your decision (Art. 6(1)(a) GDPR). When you save your first ascent we ask whether to
              show your ascents publicly. Until you answer we publish nothing, and saying no limits nothing in your
              logbook. Only a person who is at least 16 can agree: we record the date of that statement and keep it
              for as long as the account exists.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              We have asked this question since January 2027. People who kept a logbook earlier and did not switch
              publication off stay on the list under the controller's legitimate interest (Art. 6(1)(f) GDPR), which is showing the
              activity of the school's community. If this applies to you, you have the right to object (Art. 21
              GDPR) without giving a reason: just turn off the switch described below.
            </p>
          </SubSection>

          <SubSection title="Who else sees your logbook">
            <p className="text-surface-400 text-sm leading-relaxed">
              The same switch decides one more thing: while it is on, your logbook is also visible to
              <span className="text-surface-200 font-medium"> the coach in the admin panel</span> — in full,
              including the comment, the attempt count and the route rating that the public list never shows.
              There is no way to edit it there: entries are added and changed by you alone.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              One exception: if the coach runs your <span className="text-surface-200 font-medium">personal
              training calendar</span> (section 4), they see your logbook regardless of this setting — switching
              it off then takes you off the public list without ending the coaching relationship. Which of these
              states you are in is stated above the logbook itself.
            </p>
          </SubSection>

          <SubSection title="How to opt out">
            <p className="text-surface-400 text-sm leading-relaxed">
              Your account settings hold a <span className="text-surface-200 font-medium">“Share my
              ascents”</span> switch. Turning it off removes <span className="text-surface-200 font-medium">all
              </span> of your ascents from the list immediately — not after some delay, and without contacting me.
              You can turn it back on at any time. The logbook itself works regardless of this setting: entries,
              statistics and exports stay yours.
            </p>
            <p className="text-surface-400 text-sm leading-relaxed mt-3">
              Above your logbook you can see which of these states you are currently in, together with a
              shortcut to the settings — so that publication is never a surprise.
            </p>
          </SubSection>

          <SubSection title="Search engines and removing an entry">
            <p className="text-surface-400 text-sm leading-relaxed">
              The News page is public, so published entries may be indexed by search engines or kept in their
              cache. Once you switch publication off the entry disappears from the site immediately, but removing
              it from an external search engine's cache is beyond my control and may take time. Deleting the
              ascent itself (or your whole account) also takes it off the list.
            </p>
          </SubSection>
        </Section>

        <Section title="6. How Long We Store Your Data">
          <div className="space-y-3 text-surface-300 leading-relaxed">
            <p>
              <span className="text-surface-200 font-medium">Account data</span> — stored for the entire duration of the account.
              Upon deletion, all your data is permanently and irreversibly removed from the database.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Reservation history</span> — linked to your account
              and stored for the entire duration of the account. Upon account deletion it is permanently and
              irreversibly removed together with your other data.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Unconfirmed account</span> — if you do not click the
              verification link, the account and all its data are deleted automatically 7 days after registration
              (we send a reminder the day before).
            </p>
            <p>
              <span className="text-surface-200 font-medium">Activity logs</span> — automatically deleted together with your account
              (cascading deletion at database level). They cannot be recovered after account deletion.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Administrator action log</span> — the entry itself (which
              administrator did what, and when) remains, because it documents actions taken on data, including the
              deletion of an account. The moment your account is deleted, however, everything that identifies you
              disappears from it: your name and e-mail address are not stored in the entry but read from the
              account, which no longer exists. All that remains is the note “account deleted”.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Settlements and payments</span> — after account
              deletion they stay in the revenue records, but without personal data: the amount, the date and the
              session they concerned remain, while your name, e-mail address and the link to your account are
              removed. Such records can no longer be connected to anyone. We keep them because accounting and tax
              law require settlement records to be retained (Art. 17(3)(b) GDPR).
            </p>
            <p>
              <span className="text-surface-200 font-medium">Server technical logs</span> — overwritten automatically
              as new entries accumulate. They do not contain your name or your full e-mail address.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Backups</span> — daily backups of the database and of uploaded files
              (such as photos, materials and attachments) are kept for 7 days on the server and for up to 40 days in encrypted archives on Google Drive and in Oracle Cloud. In addition, before major
              technical changes (such as a database upgrade) we take a one-off backup, kept for up to 90 days. After
              these periods backups are deleted automatically and permanently (they do not go to a trash folder).
              This means deleted data and files may persist in backups for up to 40 days, or — if a backup
              before a technical change was taken in that period — for up to 90 days. The longer period is necessary
              so the service can also be restored after a failure discovered late (for example a fault that corrupted
              data several weeks earlier). Backups exist solely to restore the service after a failure, are not
              searched for any other purpose, and are never used to reinstate deleted accounts.
            </p>
            <p>
              <span className="text-surface-200 font-medium">E-mails already sent</span> — messages the service sent
              to you stay in your inbox. When you delete your account yourself, the administrator receives a single
              notification with your name, e-mail address, phone number and the number of class places freed — so
              they know whose bookings disappeared from the schedule. It is not processed any further.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Security tokens</span> (email verification: 24h, password reset: 1h,
              session: 7 days) — automatically deleted upon expiry by a built-in cleanup mechanism. The email verification
              token is the exception: it stops working after 24 hours, but its hash is deleted 7 days after the link was
              sent — so that an old link can still be used to request a new one.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Newsletter consent timestamp</span> — stored until account deletion
              as GDPR-required proof of consent.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Messages from the “Write to us” form</span> — every
              message and every reply, with the photos and PDF files attached to it, is deleted automatically a
              year after it was sent. Before that it goes
              together with the account, or when the administrator deletes the conversation. The copy of a
              message that reached the administrator’s mailbox by e-mail stays in that mailbox.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Profile picture (avatar)</span> — stored until you remove it or
              delete your account; permanently deleted together with the account.
            </p>
            <p>
              <span className="text-surface-200 font-medium">Training calendar data</span> — stored for the duration of the
              coaching arrangement. Once it ends, or once consent is withdrawn, I delete the training and weight
              data within 30 days at the latest. Individual entries — sessions, weigh-ins, materials — can be
              deleted by you at any time. The register of deleted upcoming sessions clears itself after 60 days.
              Uploaded files are removed from the server together with the entry they were attached to, and they
              also delete themselves after a year: materials attached to a session a year after they were
              attached (the date is shown next to the file), attachments sent in a conversation a year after
              they were sent. Links do not disappear, because they are not a file on the server.
            </p>
          </div>
        </Section>

        {/* 6 */}
        <Section title="7. Who We Entrust Your Data To">
          <p className="text-surface-300 leading-relaxed font-medium text-lg mb-4">
            We do not sell or share your data for commercial purposes.
          </p>
          <p className="text-surface-400 leading-relaxed mb-4">
            Your personal data is not sold, rented, or transferred to any third parties for marketing or
            advertising purposes. We use trusted external service providers that process data solely to provide
            us with their services and only to the extent necessary to run the service — in accordance with
            their terms of service and applicable data protection law:
          </p>
          <div className="space-y-3">
            <InfoItem
              title="Oracle Cloud Infrastructure (EEA)"
              description="Application server, database and encrypted backups located in the European region (Frankfurt, Germany)."
            />
            <InfoItem
              title="External e-mail provider (SMTP)"
              description="Used solely to deliver messages (account verification, newsletter, password reset). The provider does not process your data for any other purpose."
            />
            <InfoItem
              title="Google LLC (Google sign-in and backups)"
              description="If you choose to sign in with Google, your basic profile data is transmitted in accordance with the Google OAuth 2.0 terms. In addition, encrypted backups of the database and of uploaded files are stored on a private, non-public Google Drive."
            />
            <InfoItem
              title="Cloudflare, Inc. (content delivery network and attack protection)"
              description="Traffic to the service passes through the Cloudflare network, which protects it from attacks and speeds up page loading. In doing so Cloudflare processes technical connection data, including your IP address; it has no access to the database."
            />
          </div>
          <p className="text-surface-400 leading-relaxed mt-4">
            In the news, on the videos page and in training materials I show YouTube videos and Instagram posts.
            Thumbnails and players load from the servers of Google (YouTube) and Meta (Instagram), which — as with
            any page view — receive standard technical information such as your IP address. They use it under
            their own privacy policies. The legal basis is my legitimate interest in showing videos and exercises
            (Art. 6(1)(f) GDPR).
          </p>
          <div className="mt-4 bg-surface-800/50 rounded-xl p-4">
            <p className="text-surface-200 font-medium text-sm mb-1">Transfers outside the EEA</p>
            <p className="text-surface-500 text-sm leading-relaxed">
              The server and database remain within the EEA. For Google services (Google sign-in and backups on
              Google Drive) and Cloudflare — providers based in the USA — some data may be processed outside the EEA. The backup
              covers the whole database and the uploaded files, and therefore training-calendar data as well; it is encrypted before
              upload and kept on a private, non-public Google Drive, and a second encrypted copy stays within the EEA. Such
              transfers rely on the EU‑US Data Privacy Framework (Google and Cloudflare are certified) and the Standard
              Contractual Clauses approved by the European Commission (SCC), which ensure an adequate level of
              protection. You can obtain a copy of the safeguards in place by contacting me.
            </p>
          </div>
        </Section>

        {/* 7 */}
        <Section title="8. Your Rights">
          <p className="text-surface-400 leading-relaxed mb-4">Under GDPR, you have the following rights:</p>
          <div className="space-y-3">
            <Right title="Right of access" description="You may ask at any time what data we hold about you." />
            <Right title="Right to rectification" description="If your data is inaccurate or incomplete, you can correct it in account settings." />
            <Right title="Right to erasure (“right to be forgotten”)" description="You can delete your account in settings or ask for it by e-mail to the contact address. Deletion is immediate and permanent: your account, bookings, waitlist entries, training calendar, climbing logbook, messages and uploaded files are removed from the database, and your name and e-mail address disappear from the administrator action log and from settlements (amounts and payment dates remain without them, see section 6). The account cannot be restored. The only exceptions are described in section 6: encrypted backups (up to 40 days, or 90 days if a backup before a technical change was taken in that period) and e-mails that have already been sent." />
            <Right title="Right to restriction of processing" description="You may request restriction of processing in certain circumstances." />
            <Right title="Right to data portability" description="You may request that your data be provided in a structured, commonly used format." />
            <Right title="Right to object" description="You may object to processing based on legitimate interest." />
            <Right title="Withdrawal of newsletter consent" description="You may unsubscribe at any time — via the unsubscribe link in any email or in account settings. Withdrawal does not affect the lawfulness of processing prior to withdrawal." />
            <Right title="Withdrawal of training-calendar consent" description="You may withdraw it at any time by writing to the contact address — I then delete your training and weight data and the calendar becomes unavailable. Your account and bookings remain untouched." />
          </div>
          <p className="text-surface-400 text-sm mt-6 leading-relaxed">
            You also have the right to lodge a complaint with a supervisory authority. In Poland: Prezes Urzędu Ochrony Danych Osobowych (PUODO), ul. Stawki 2, 00-193 Warsaw. In your country of residence, you may contact your local data protection authority.
          </p>
        </Section>

        {/* 8 */}
        <Section title="9. Data Security">
          <p className="text-surface-400 leading-relaxed mb-4">
            I apply multi-layered technical safeguards to protect your data:
          </p>
          <DataList items={[
            'Passwords stored exclusively as bcrypt hashes — even I do not know your password',
            'Security tokens hashed with SHA-256 before being stored in the database',
            'Encrypted HTTPS connection across the entire site',
            'JWT tokens with a short lifespan (15 minutes) — minimising risk in the event of a leak',
            'Accounts automatically locked after repeated failed login attempts',
            'Rate limiting — protection against brute-force attacks',
            'Strict file upload validation — protection against path traversal attacks',
          ]} />
        </Section>

        {/* 9 */}
        <Section title="10. Changes to This Privacy Policy">
          <p className="text-surface-400 leading-relaxed">
            In the event of significant changes to this privacy policy, I will notify you in advance —
            by e-mail or via a notice on the site. The date of the last update is always visible at the
            top of this page. I encourage you to review it periodically.
          </p>
        </Section>

        {/* 10 */}
        <Section title="11. Contact Regarding Personal Data">
          <p className="text-surface-400 leading-relaxed">
            If you have any questions about how your personal data is processed, wish to exercise your rights,
            or have any concerns — please write to me. I will treat every request seriously and respond as
            quickly as possible.
          </p>
          <a
            href="mailto:mateusz.nawratek@outlook.com"
            className="inline-block mt-4 text-primary-400 hover:text-primary-300 transition-colors font-medium"
          >
            mateusz.nawratek@outlook.com
          </a>
        </Section>

      </div>
    </div>
  )
}

// ==================== Sub-components ====================

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    // scroll-mt keeps the heading clear of the fixed navbar when linked to by #hash
    <div id={id} className="scroll-mt-24 bg-surface-900 border border-surface-800 rounded-2xl p-6 sm:p-8">
      <h2 className="text-xl font-semibold text-surface-100 mb-5">{title}</h2>
      {children}
    </div>
  )
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h3 className="text-sm font-semibold text-surface-300 uppercase tracking-wider mb-2">{title}</h3>
      {children}
    </div>
  )
}

function DataList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-surface-400 text-sm leading-relaxed">
          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />
          {item}
        </li>
      ))}
    </ul>
  )
}

function LegalBasis({ purpose, basis }: { purpose: string; basis: string }) {
  return (
    <div className="bg-surface-800/50 rounded-xl p-4">
      <p className="text-surface-200 font-medium text-sm mb-1">{purpose}</p>
      <p className="text-surface-500 text-sm leading-relaxed">{basis}</p>
    </div>
  )
}

function InfoItem({ title, description }: { title: string; description: string }) {
  return (
    <div className="bg-surface-800/50 rounded-xl p-4">
      <p className="text-surface-200 font-medium text-sm mb-1">{title}</p>
      <p className="text-surface-500 text-sm leading-relaxed">{description}</p>
    </div>
  )
}

function Right({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-1 w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />
      <div>
        <span className="text-surface-200 font-medium text-sm">{title}</span>
        <span className="text-surface-500 text-sm"> — {description}</span>
      </div>
    </div>
  )
}
