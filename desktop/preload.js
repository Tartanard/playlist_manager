const { contextBridge, ipcRenderer } = require('electron');

/** What the settings page may ask of the application (nothing else is exposed) */
contextBridge.exposeInMainWorld('desktop', {
    getSettings: () => ipcRenderer.invoke('settings:get'),
    saveSettings: async (settings) => {
        const result = await ipcRenderer.invoke('settings:save', settings);
        if (result.ok) ipcRenderer.send('settings:saved');
        return result;
    },
    chooseFolder: () => ipcRenderer.invoke('settings:choose-folder'),
    openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
