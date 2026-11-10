(function () {
  'use strict';

  var isAdminPage = document.documentElement.dataset.adminPage === 'true';
  if (isAdminPage) return;
}());
