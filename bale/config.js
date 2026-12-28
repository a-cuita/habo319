// The one place the Bale Gardener Class page is connected to its backend.
// API_URL is the bale web app's /exec URL; while it's empty the page shows its
// "coming soon" state instead of calling a backend. Opened on the web app's
// own link (its dev link, while it's tried), the page calls the backend
// directly and this isn't used.
window.BALE_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycby8TtoEy3Q12RahrCB8WCpWIrD7IlrtaxMKveoG0ZIBK62cwv__A4zSKc1V8RJyrZw/exec'
};
