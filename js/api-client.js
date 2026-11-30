(function () {
    const DEFAULT_API_BASE = `${window.location.protocol}//${window.location.hostname}:5000`;

    function getApiBase() {
        return window.API_BASE_URL || DEFAULT_API_BASE;
    }

    function getToken() {
        try {
            return sessionStorage.getItem('authToken')
                || sessionStorage.getItem('ownerToken')
                || sessionStorage.getItem('staffToken')
                || '';
        } catch (_) {
            return '';
        }
    }

    window.ApiClient = {
        getBaseUrl: getApiBase,
        getToken,
        async request(path, options) {
            const settings = { ...(options || {}) };
            settings.headers = { ...(settings.headers || {}) };
            if (settings.body && typeof settings.body !== 'string') {
                settings.headers['Content-Type'] = settings.headers['Content-Type'] || 'application/json';
                settings.body = JSON.stringify(settings.body);
            }
            const token = getToken();
            if (token) settings.headers.Authorization = `Bearer ${token}`;

            const response = await fetch(`${getApiBase()}${path}`, settings);
            let data = null;
            const text = await response.text();
            if (text) {
                try {
                    data = JSON.parse(text);
                } catch (_) {
                    data = { message: text };
                }
            }
            if (!response.ok) {
                const error = new Error(data?.error || data?.message || `Request failed (${response.status})`);
                error.status = response.status;
                error.data = data;
                throw error;
            }
            return data;
        },
    };
})();
