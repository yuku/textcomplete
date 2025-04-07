+(function ($) {
  "use strict";

  var $window = $(window);

  var include = function (zippedData, datum) {
    var i, elem;
    var idProperty = datum.strategy.idProperty;
    for (i = 0; i < zippedData.length; i++) {
      elem = zippedData[i];
      if (elem.strategy !== datum.strategy) continue;
      if (idProperty) {
        if (elem.value[idProperty] === datum.value[idProperty]) return true;
      } else {
        if (elem.value === datum.value) return true;
      }
    }
    return false;
  };

  var dropdownViews = {};
  $(document).on("click", function (e) {
    var id = e.originalEvent && e.originalEvent.keepTextCompleteDropdown;
    $.each(dropdownViews, function (key, view) {
      if (key !== id) {
        view.deactivate();
      }
    });
  });

  var commands = {
    SKIP_DEFAULT: 0,
    KEY_UP: 1,
    KEY_DOWN: 2,
    KEY_ENTER: 3,
    KEY_PAGEUP: 4,
    KEY_PAGEDOWN: 5,
    KEY_ESCAPE: 6,
  };

  // Dropdown view
  // =============

  // Construct Dropdown object.
  //
  // element - Textarea or contenteditable element.
  function Dropdown(element, completer, option) {
    this.$el = Dropdown.createElement(option);
    this.completer = completer;
    this.id = completer.id + "dropdown";
    this._data = []; // zipped data.
    this.$inputEl = $(element);
    this.option = option;

    // Override setPosition method.
    if (option.listPosition) {
      this.setPosition = option.listPosition;
    }
    if (option.height) {
      this.$el.height(option.height);
    }
    var self = this;
    $.each(
      [
        "maxCount",
        "placement",
        "footer",
        "header",
        "noResultsMessage",
        "className",
      ],
      function (_i, name) {
        if (option[name] != null) {
          self[name] = option[name];
        }
      }
    );
    this._bindEvents(element);
    dropdownViews[this.id] = this;
  }

  $.extend(Dropdown, {
    // Class methods
    // -------------

    createElement: function (option) {
      var $parent = option.appendTo;
      if (!($parent instanceof $)) {
        $parent = $($parent);
      }
      var $el = $("<ul></ul>")
        .addClass(option.dropdownClassName)
        .attr("id", "textcomplete-dropdown-" + option._oid)
        .css({
          display: "none",
          left: 0,
          position: "absolute",
          zIndex: option.zIndex,
        })
        .appendTo($parent);
      return $el;
    },
  });

  $.extend(Dropdown.prototype, {
    // Public properties
    // -----------------

    $el: null, // jQuery object of ul.dropdown-menu element.
    $inputEl: null, // jQuery object of target textarea.
    completer: null,
    footer: null,
    header: null,
    id: null,
    maxCount: null,
    placement: "",
    shown: false,
    data: [], // Shown zipped data.
    className: "",

    // Public methods
    // --------------

    destroy: function () {
      // Don't remove $el because it may be shared by several textcompletes.
      this.deactivate();

      this.$el.off("." + this.id);
      this.$inputEl.off("." + this.id);
      this.clear();
      this.$el.remove();
      this.$el = this.$inputEl = this.completer = null;
      delete dropdownViews[this.id];
    },

    render: function (zippedData) {
      var contentsHtml = this._buildContents(zippedData);
      var unzippedData = $.map(zippedData, function (d) {
        return d.value;
      });
      if (zippedData.length) {
        var strategy = zippedData[0].strategy;
        if (strategy.id) {
          this.$el.attr("data-strategy", strategy.id);
        } else {
          this.$el.removeAttr("data-strategy");
        }
        this._renderHeader(unzippedData);
        this._renderFooter(unzippedData);
        if (contentsHtml) {
          this._renderContents(contentsHtml);
          this._fitToBottom();
          this._fitToRight();
          this._activateIndexedItem();
        }
        this._setScroll();
      } else if (this.noResultsMessage) {
        this._renderNoResultsMessage(unzippedData);
      } else if (this.shown) {
        this.deactivate();
      }
    },

    setPosition: function (pos) {
      // Make the dropdown fixed if the input is also fixed
      // This can't be done during init, as textcomplete may be used on multiple elements on the same page
      // Because the same dropdown is reused behind the scenes, we need to recheck every time the dropdown is showed
      var position = "absolute";
      // Check if input or one of its parents has positioning we need to care about
      this.$inputEl.add(this.$inputEl.parents()).each(function () {
        if ($(this).css("position") === "absolute")
          // The element has absolute positioning, so it's all OK
          return false;
        if ($(this).css("position") === "fixed") {
          pos.top -= $window.scrollTop();
          pos.left -= $window.scrollLeft();
          position = "fixed";
          return false;
        }
      });
      this.$el.css(this._applyPlacement(pos));
      this.$el.css({ position: position }); // Update positioning

      return this;
    },

    clear: function () {
      this.$el.html("");
      this.data = [];
      this._index = 0;
      this._$header = this._$footer = this._$noResultsMessage = null;
    },

    activate: function () {
      if (!this.shown) {
        this.clear();
        this.$el.show();
        if (this.className) {
          this.$el.addClass(this.className);
        }
        this.completer.fire("textComplete:show");
        this.shown = true;
      }
      return this;
    },

    deactivate: function () {
      if (this.shown) {
        var self = this;
        setTimeout(function () {
          self.$el.hide();
          if (self.className) {
            self.$el.removeClass(self.className);
          }
          self.completer.fire("textComplete:hide");
          self.shown = false;
        }, 0);
        return self;
      } else {
        return this;
      }
    },

    isUp: function (e) {
      return e.keyCode === 38 || (e.ctrlKey && e.keyCode === 80); // UP, Ctrl-P
    },

    isDown: function (e) {
      return e.keyCode === 40 || (e.ctrlKey && e.keyCode === 78); // DOWN, Ctrl-N
    },

    isEnter: function (e) {
      var modifiers = e.ctrlKey || e.altKey || e.metaKey || e.shiftKey;
      return (
        !modifiers &&
        (e.keyCode === 13 ||
          e.keyCode === 9 ||
          (this.option.completeOnSpace === true && e.keyCode === 32))
      ); // ENTER, TAB
    },

    isPageup: function (e) {
      return e.keyCode === 33; // PAGEUP
    },

    isPagedown: function (e) {
      return e.keyCode === 34; // PAGEDOWN
    },

    isEscape: function (e) {
      return e.keyCode === 27; // ESCAPE
    },

    // Private properties
    // ------------------

    _data: null, // Currently shown zipped data.
    _index: null,
    _$header: null,
    _$noResultsMessage: null,
    _$footer: null,

    // Private methods
    // ---------------

    _bindEvents: function () {
      this.$el.on(
        "mousedown." + this.id,
        ".textcomplete-item",
        $.proxy(this._onClick, this)
      );
      this.$el.on(
        "touchstart." + this.id,
        ".textcomplete-item",
        $.proxy(this._onClick, this)
      );
      this.$el.on(
        "mouseover." + this.id,
        ".textcomplete-item",
        $.proxy(this._onMouseover, this)
      );
      this.$inputEl.on("keydown." + this.id, $.proxy(this._onKeydown, this));
    },

    _onClick: function (e) {
      var $el = $(e.target);
      e.preventDefault();
      e.originalEvent.keepTextCompleteDropdown = this.id;
      if (!$el.hasClass("textcomplete-item")) {
        $el = $el.closest(".textcomplete-item");
      }
      var datum = this.data[parseInt($el.data("index"), 10)];
      this.completer.select(datum.value, datum.strategy, e);
      var self = this;
      // Deactive at next tick to allow other event handlers to know whether
      // the dropdown has been shown or not.
      setTimeout(function () {
        self.deactivate();
        if (e.type === "touchstart") {
          self.$inputEl.focus();
        }
      }, 0);
    },

    // Activate hovered item.
    _onMouseover: function (e) {
      var $el = $(e.target);
      e.preventDefault();
      if (!$el.hasClass("textcomplete-item")) {
        $el = $el.closest(".textcomplete-item");
      }
      this._index = parseInt($el.data("index"), 10);
      this._activateIndexedItem();
    },

    _onKeydown: function (e) {
      if (!this.shown) {
        return;
      }

      var command;

      if ($.isFunction(this.option.onKeydown)) {
        command = this.option.onKeydown(e, commands);
      }

      if (command == null) {
        command = this._defaultKeydown(e);
      }

      switch (command) {
        case commands.KEY_UP:
          e.preventDefault();
          this._up();
          break;
        case commands.KEY_DOWN:
          e.preventDefault();
          this._down();
          break;
        case commands.KEY_ENTER:
          e.preventDefault();
          this._enter(e);
          break;
        case commands.KEY_PAGEUP:
          e.preventDefault();
          this._pageup();
          break;
        case commands.KEY_PAGEDOWN:
          e.preventDefault();
          this._pagedown();
          break;
        case commands.KEY_ESCAPE:
          e.preventDefault();
          this.deactivate();
          break;
      }
    },

    _defaultKeydown: function (e) {
      if (this.isUp(e)) {
        return commands.KEY_UP;
      } else if (this.isDown(e)) {
        return commands.KEY_DOWN;
      } else if (this.isEnter(e)) {
        return commands.KEY_ENTER;
      } else if (this.isPageup(e)) {
        return commands.KEY_PAGEUP;
      } else if (this.isPagedown(e)) {
        return commands.KEY_PAGEDOWN;
      } else if (this.isEscape(e)) {
        return commands.KEY_ESCAPE;
      }
    },

    _up: function () {
      if (this._index === 0) {
        this._index = this.data.length - 1;
      } else {
        this._index -= 1;
      }
      this._activateIndexedItem();
      this._setScroll();
    },

    _down: function () {
      if (this._index === this.data.length - 1) {
        this._index = 0;
      } else {
        this._index += 1;
      }
      this._activateIndexedItem();
      this._setScroll();
    },

    _enter: function (e) {
      var datum =
        this.data[parseInt(this._getActiveElement().data("index"), 10)];
      this.completer.select(datum.value, datum.strategy, e);
      this.deactivate();
    },

    _pageup: function () {
      var target = 0;
      var threshold =
        this._getActiveElement().position().top - this.$el.innerHeight();
      this.$el.children().each(function (i) {
        if ($(this).position().top + $(this).outerHeight() > threshold) {
          target = i;
          return false;
        }
      });
      this._index = target;
      this._activateIndexedItem();
      this._setScroll();
    },

    _pagedown: function () {
      var target = this.data.length - 1;
      var threshold =
        this._getActiveElement().position().top + this.$el.innerHeight();
      this.$el.children().each(function (i) {
        if ($(this).position().top > threshold) {
          target = i;
          return false;
        }
      });
      this._index = target;
      this._activateIndexedItem();
      this._setScroll();
    },

    _activateIndexedItem: function () {
      this.$el.find(".textcomplete-item.active").removeClass("active");
      this._getActiveElement().addClass("active");
    },

    _getActiveElement: function () {
      return this.$el.children(".textcomplete-item:nth(" + this._index + ")");
    },

    _setScroll: function () {
      var $activeEl = this._getActiveElement();
      var itemTop = $activeEl.position().top;
      var itemHeight = $activeEl.outerHeight();
      var visibleHeight = this.$el.innerHeight();
      var visibleTop = this.$el.scrollTop();
      if (
        this._index === 0 ||
        this._index == this.data.length - 1 ||
        itemTop < 0
      ) {
        this.$el.scrollTop(itemTop + visibleTop);
      } else if (itemTop + itemHeight > visibleHeight) {
        this.$el.scrollTop(itemTop + itemHeight + visibleTop - visibleHeight);
      }
    },

    _buildContents: function (zippedData) {
      var datum, i, index;
      var html = "";
      for (i = 0; i < zippedData.length; i++) {
        if (this.data.length === this.maxCount) break;
        datum = zippedData[i];
        if (include(this.data, datum)) {
          continue;
        }
        index = this.data.length;
        this.data.push(datum);
        html += '<li class="textcomplete-item" data-index="' + index + '"><a>';
        html += datum.strategy.template(datum.value, datum.term);
        html += "</a></li>";
      }
      return html;
    },

    _renderHeader: function (unzippedData) {
      if (this.header) {
        if (!this._$header) {
          this._$header = $('<li class="textcomplete-header"></li>').prependTo(
            this.$el
          );
        }
        var html = $.isFunction(this.header)
          ? this.header(unzippedData)
          : this.header;
        this._$header.html(html);
      }
    },

    _renderFooter: function (unzippedData) {
      if (this.footer) {
        if (!this._$footer) {
          this._$footer = $('<li class="textcomplete-footer"></li>').appendTo(
            this.$el
          );
        }
        var html = $.isFunction(this.footer)
          ? this.footer(unzippedData)
          : this.footer;
        this._$footer.html(html);
      }
    },

    _renderNoResultsMessage: function (unzippedData) {
      if (this.noResultsMessage) {
        if (!this._$noResultsMessage) {
          this._$noResultsMessage = $(
            '<li class="textcomplete-no-results-message"></li>'
          ).appendTo(this.$el);
        }
        var html = $.isFunction(this.noResultsMessage)
          ? this.noResultsMessage(unzippedData)
          : this.noResultsMessage;
        this._$noResultsMessage.html(html);
      }
    },

    _renderContents: function (html) {
      if (this._$footer) {
        this._$footer.before(html);
      } else {
        this.$el.append(html);
      }
    },

    _fitToBottom: function () {
      var windowScrollBottom = $window.scrollTop() + $window.height();
      var height = this.$el.height();
      if (this.$el.position().top + height > windowScrollBottom) {
        // only do this if we are not in an iframe
        if (!this.completer.$iframe) {
          this.$el.offset({ top: windowScrollBottom - height });
        }
      }
    },

    _fitToRight: function () {
      // We don't know how wide our content is until the browser positions us, and at that point it clips us
      // to the document width so we don't know if we would have overrun it. As a heuristic to avoid that clipping
      // (which makes our elements wrap onto the next line and corrupt the next item), if we're close to the right
      // edge, move left. We don't know how far to move left, so just keep nudging a bit.
      var tolerance = this.option.rightEdgeOffset; // pixels. Make wider than vertical scrollbar because we might not be able to use that space.
      var lastOffset = this.$el.offset().left,
        offset;
      var width = this.$el.width();
      var maxLeft = $window.width() - tolerance;
      while (lastOffset + width > maxLeft) {
        this.$el.offset({ left: lastOffset - tolerance });
        offset = this.$el.offset().left;
        if (offset >= lastOffset) {
          break;
        }
        lastOffset = offset;
      }
    },

    _applyPlacement: function (position) {
      // If the 'placement' option set to 'top', move the position above the element.
      if (this.placement.indexOf("top") !== -1) {
        // Overwrite the position object to set the 'bottom' property instead of the top.
        position = {
          top: "auto",
          bottom:
            this.$el.parent().height() - position.top + position.lineHeight,
          left: position.left,
        };
      } else {
        position.bottom = "auto";
        delete position.lineHeight;
      }
      if (this.placement.indexOf("absleft") !== -1) {
        position.left = 0;
      } else if (this.placement.indexOf("absright") !== -1) {
        position.right = 0;
        position.left = "auto";
      }
      return position;
    },
  });

  $.fn.textcomplete.Dropdown = Dropdown;
  $.extend($.fn.textcomplete, commands);
})(jQuery);
