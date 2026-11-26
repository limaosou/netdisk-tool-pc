/* 预加载脚本：把「选本地文件 + 算哈希」两项能力安全暴露给网页端。
 * contextIsolation=true，网页拿不到 Node 能力，只能调下面这三个受控接口。
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('limaosouBridge', {
  isDesktop: true,
  version: process.env.APP_VERSION || '',

  // 弹系统文件选择框（可多选），返回绝对路径数组；取消返回 []
  pickFiles: () => ipcRenderer.invoke('local-hash:pick'),

  // 传入路径数组，返回 [{ok,path,name,size,md5,sha1} | {ok:false,error}]
  hashFiles: (paths) => ipcRenderer.invoke('local-hash:run', paths),

  // 进度回调：{type:'progress',bytes,total} 或 {type:'file-done',done,total}
  // 返回取消监听的函数
  onHashProgress: (cb) => {
    const handler = (_e, payload) => { try { cb(payload); } catch (_) {} };
    ipcRenderer.on('local-hash:progress', handler);
    return () => ipcRenderer.removeListener('local-hash:progress', handler);
  },
});
